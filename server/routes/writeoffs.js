const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { sendMail } = require('../mailer');

// Создание заявки (теперь только для авторизованных)
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { item_code, equipment_id, quantity, requested_by, comment } = req.body;
    if (!item_code || quantity == null || quantity <= 0) {
      return res.status(400).json({ error: 'Код позиции и количество обязательны' });
    }

    const itemRes = await pool.query(
      'SELECT code, name, unit, quantity, department_id FROM inventory WHERE code = $1 LIMIT 1',
      [item_code]
    );
    const item = itemRes.rows[0];
    if (!item) return res.status(404).json({ error: 'Позиция с таким кодом не найдена' });
    
    // Проверка остатков с учетом pending-заявок (чтобы не уйти в минус)
    const pendingQtyRes = await pool.query(
      `SELECT COALESCE(SUM(quantity), 0) AS pending_qty 
       FROM write_offs 
       WHERE item_code = $1 AND department_id = $2 AND status = 'pending'`,
      [item_code, item.department_id]
    );
    const pendingQty = Number(pendingQtyRes.rows[0].pending_qty);
    
    if (quantity > (item.quantity - pendingQty)) {
      return res.status(400).json({ 
        error: `Недостаточно свободного остатка. Всего: ${item.quantity}, в ожидании: ${pendingQty}. Доступно: ${item.quantity - pendingQty}` 
      });
    }

    // Определяем, кто запросил (берем из токена, а не из тела запроса)
    const requesterName = req.user.display_name || req.user.username || 'сотрудник';

    const result = await pool.query(`
      INSERT INTO write_offs (item_code, department_id, item_name, equipment_id, quantity, unit, requested_by, comment)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id
    `, [item_code, item.department_id, item.name, equipment_id || null, quantity, item.unit, requesterName, comment || '']);

    const newId = result.rows[0].id;

    // Отправляем уведомления (асинхронно)
    const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (adminEmails.length > 0) {
      const equipRes = equipment_id ? await pool.query('SELECT name FROM equipment WHERE id = $1', [equipment_id]) : { rows: [] };
      const equipmentName = equipRes.rows[0]?.name || 'не указано';
      
      // Экранируем HTML (простая защита от XSS в письмах)
      const escapeHtml = (str) => String(str).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
      
      const mailHtml = `
        <h3>Новая заявка на списание</h3>
        <table border="1" cellpadding="5" style="border-collapse:collapse;">
          <tr><td><b>Код</b></td><td>${escapeHtml(item_code)}</td></tr>
          <tr><td><b>Наименование</b></td><td>${escapeHtml(item.name)}</td></tr>
          <tr><td><b>Количество</b></td><td>${escapeHtml(quantity)} ${escapeHtml(item.unit)}</td></tr>
          <tr><td><b>Оборудование</b></td><td>${escapeHtml(equipmentName)}</td></tr>
          <tr><td><b>Запросил</b></td><td>${escapeHtml(requesterName)}</td></tr>
          <tr><td><b>Комментарий</b></td><td>${escapeHtml(comment || '—')}</td></tr>
        </table>
        <p>Перейти в <a href="${process.env.APP_URL || 'https://brandmee.site'}/admin-writeoffs.html">админ-панель</a></p>
      `;
      sendMail({
        to: adminEmails.join(','),
        subject: `Новая заявка на списание: ${item.name}`,
        html: mailHtml
      }).catch(err => console.error('Ошибка отправки уведомления:', err));
    }

    res.json({ ok: true, id: newId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка создания запроса на списание' });
  }
});

// Получение списка (админ, модератор, кладовщик) – фильтрация по отделу
router.get('/', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), async (req, res) => {
  try {
    let query = `
      SELECT wo.*, eq.name AS equipment_name, i.model AS model,
             u.display_name AS requester_display_name
      FROM write_offs wo
      LEFT JOIN equipment eq ON wo.equipment_id = eq.id
      LEFT JOIN inventory i ON wo.item_code = i.code AND wo.department_id = i.department_id
      LEFT JOIN users u ON wo.requested_by = u.username OR wo.requested_by = u.display_name
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    // Если пользователь не админ, показываем только его отдел
    if (req.user.role !== 'admin') {
      query += ` AND wo.department_id = $${paramIndex++}`;
      params.push(req.user.department_id);
    } else if (req.query.department_id) {
      // Админ может фильтровать по department_id
      query += ` AND wo.department_id = $${paramIndex++}`;
      params.push(req.query.department_id);
    }

    // Остальные фильтры
    if (req.query.status) {
      query += ` AND wo.status = $${paramIndex++}`;
      params.push(req.query.status);
    }
    if (req.query.equipment) {
      query += ` AND eq.name ILIKE $${paramIndex++}`;
      params.push(`%${req.query.equipment}%`);
    }
    if (req.query.from) {
      query += ` AND wo.requested_at >= $${paramIndex++}`;
      params.push(req.query.from);
    }
    if (req.query.to) {
      query += ` AND wo.requested_at <= $${paramIndex++}`;
      params.push(req.query.to + ' 23:59:59');
    }

    query += ' ORDER BY wo.requested_at DESC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка получения списка списаний' });
  }
});

// Пакетное создание заявок на списание
router.post('/batch', authMiddleware, async (req, res) => {
  const { items, equipment_id, comment } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Список позиций пуст' });
  }

  // 1. Валидация и группировка дубликатов до открытия транзакции
  const groupedItems = new Map();
  for (const rawItem of items) {
    const code = String(rawItem?.code || '').trim();
    const qty = Number(rawItem?.quantity);

    if (!code) {
      return res.status(400).json({ error: 'Указан пустой код позиции' });
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ error: `Некорректное количество для позиции ${code}` });
    }

    groupedItems.set(code, (groupedItems.get(code) || 0) + qty);
  }

  // 2. Сортировка по коду для предотвращения Deadlock
  const sortedCodes = Array.from(groupedItems.keys()).sort();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 3. Блокируем все нужные строки одним запросом в строго заданном порядке
    const invRes = await client.query(
      `SELECT code, name, unit, quantity, department_id 
       FROM inventory 
       WHERE code = ANY($1::text[]) 
       ORDER BY code 
       FOR UPDATE`,
      [sortedCodes]
    );

    const inventoryMap = new Map(invRes.rows.map(row => [row.code, row]));

    // Проверяем, что все позиции найдены
    for (const code of sortedCodes) {
      if (!inventoryMap.has(code)) {
        throw new Error(`Позиция ${code} не найдена`);
      }
    }

    // 4. Получаем все pending-остатки одним запросом
    const pendingRes = await client.query(
      `SELECT item_code, department_id, COALESCE(SUM(quantity), 0) AS pending_qty 
       FROM write_offs 
       WHERE item_code = ANY($1::text[]) AND status = 'pending' 
       GROUP BY item_code, department_id`,
      [sortedCodes]
    );

    const pendingMap = new Map(
      pendingRes.rows.map(row => [`${row.item_code}:${row.department_id}`, Number(row.pending_qty)])
    );

    const createdIds = [];
    const emailItems = [];
    const requesterName = req.user.display_name || req.user.username || 'сотрудник';

    // 5. Проверяем остатки и создаем заявки
    for (const code of sortedCodes) {
      const item = inventoryMap.get(code);
      const requestedQty = groupedItems.get(code);
      const totalQty = Number(item.quantity);
      const pendingQty = pendingMap.get(`${code}:${item.department_id}`) || 0;
      const availableQty = totalQty - pendingQty;

      if (requestedQty > availableQty) {
        throw new Error(
          `Недостаточно свободного остатка для ${item.name}. Всего на складе: ${totalQty}, в ожидании: ${pendingQty}. Доступно для списания: ${availableQty}`
        );
      }

      const result = await client.query(
        `INSERT INTO write_offs 
          (item_code, department_id, item_name, equipment_id, quantity, unit, requested_by, comment, status) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending') 
         RETURNING id`,
        [code, item.department_id, item.name, equipment_id || null, requestedQty, item.unit, requesterName, comment || '']
      );

      createdIds.push(result.rows[0].id);
      emailItems.push({ code, name: item.name, quantity: requestedQty, unit: item.unit });
    }

    await client.query('COMMIT');
    
    // Здесь отправка email (строго после COMMIT!) и ответ клиенту
    // res.json({ success: true, ids: createdIds });

  } catch (err) {
    await client.query('ROLLBACK');
    // Обработка ошибки (например, 400 для бизнес-ошибок и 500 для системных)
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});
    
    // ==========================================
    // ОТПРАВКА ОДНОГО ОБЩЕГО ПИСЬМА АДМИНАМ
    // ==========================================
    const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim()).filter(Boolean);
    if (adminEmails.length > 0) {
      const equipRes = equipment_id ? await pool.query('SELECT name FROM equipment WHERE id = $1', [equipment_id]) : { rows: [] };
      const equipmentName = equipRes.rows[0]?.name || 'не указано';
      
      const escapeHtml = (str) => String(str).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
      
      let tableRows = '';
      emailItems.forEach(item => {
          tableRows += `
            <tr>
              <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(item.code)}</td>
              <td style="padding: 8px; border: 1px solid #ddd;">${escapeHtml(item.name)}</td>
              <td style="padding: 8px; border: 1px solid #ddd; text-align: center; font-weight: bold;">${item.quantity} ${escapeHtml(item.unit)}</td>
            </tr>
          `;
      });

      const mailHtml = `
        <h3>Новая пакетная заявка на списание</h3>
        <p><b>Запросил:</b> ${escapeHtml(requesterName)}</p>
        <p><b>Оборудование:</b> ${escapeHtml(equipmentName)}</p>
        <p><b>Комментарий:</b> ${escapeHtml(comment || '—')}</p>
        
        <table style="border-collapse: collapse; width: 100%; max-width: 600px; font-family: Arial, sans-serif;">
          <thead>
            <tr style="background-color: #f4f4f4;">
              <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Код</th>
              <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">Наименование</th>
              <th style="padding: 8px; border: 1px solid #ddd;">Количество</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>
        
        <p style="margin-top: 20px;">
          <a href="${process.env.APP_URL || 'https://brandmee.site'}/admin/admin_writeoffs.html" style="background: #2e86c1; color: #fff; padding: 10px 15px; border-radius: 5px; text-decoration: none; display: inline-block;">
            Перейти в админ-панель
          </a>
        </p>
      `;
      
      sendMail({
        to: adminEmails.join(','),
        subject: `Пакетное списание: ${emailItems.length} позиций`,
        html: mailHtml
      }).catch(err => console.error('Ошибка отправки пакетного уведомления:', err));
    }

    res.json({ ok: true, count: createdIds.length });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Ошибка пакетного списания:', err.message);
    res.status(400).json({ error: err.message || 'Ошибка создания заявок' });
  } finally {
    client.release();
  }
});

// ---------- GET /api/write-offs/item/:code ----------
// Статистика списаний по конкретной позиции — доступно всем авторизованным
router.get('/item/:code', authMiddleware, async (req, res) => {
    try {
        const code = req.params.code;

        const totals = await pool.query(`
            SELECT
                COUNT(*) AS total_count,
                COUNT(*) FILTER (WHERE status = 'approved') AS approved_count,
                COUNT(*) FILTER (WHERE status = 'pending')  AS pending_count,
                COUNT(*) FILTER (WHERE status = 'rejected') AS rejected_count,
                COALESCE(SUM(quantity) FILTER (WHERE status = 'approved'), 0) AS total_qty_approved,
                COALESCE(SUM(quantity) FILTER (WHERE status = 'pending'),  0) AS total_qty_pending
            FROM write_offs
            WHERE item_code = $1
        `, [code]);

        const byEquipment = await pool.query(`
            SELECT eq.name AS equipment,
                   SUM(wo.quantity) AS total_qty,
                   COUNT(*) AS count
            FROM write_offs wo
            LEFT JOIN equipment eq ON wo.equipment_id = eq.id
            WHERE wo.item_code = $1 AND wo.status = 'approved'
            GROUP BY eq.name
            ORDER BY total_qty DESC
            LIMIT 10
        `, [code]);

        const byMonth = await pool.query(`
            SELECT TO_CHAR(requested_at, 'YYYY-MM') AS month,
                   SUM(quantity) AS total_qty,
                   COUNT(*) AS count
            FROM write_offs
            WHERE item_code = $1 AND status = 'approved'
              AND requested_at >= NOW() - INTERVAL '12 months'
            GROUP BY month
            ORDER BY month
        `, [code]);

        const last = await pool.query(`
            SELECT wo.id, wo.requested_at, wo.quantity, wo.unit, wo.status,
                   wo.requested_by, wo.comment,
                   eq.name AS equipment_name
            FROM write_offs wo
            LEFT JOIN equipment eq ON wo.equipment_id = eq.id
            WHERE wo.item_code = $1
            ORDER BY wo.requested_at DESC
            LIMIT 20
        `, [code]);

        const item = await pool.query(
            'SELECT code, name, model, unit, quantity FROM inventory WHERE code = $1 LIMIT 1',
            [code]
        );

        res.json({
            item: item.rows[0] || null,
            totals: totals.rows[0],
            byEquipment: byEquipment.rows,
            byMonth: byMonth.rows,
            last: last.rows
        });
    } catch (err) {
        console.error('Ошибка получения статистики списаний:', err);
        res.status(500).json({ error: 'Ошибка получения статистики' });
    }
});

// Изменение статуса с защитой от race condition
router.patch('/:id', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), async (req, res) => {
  let client;
  try {
    const { status } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Статус может быть только approved или rejected' });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    // 1. Блокируем строку заявки
    const woRes = await client.query('SELECT * FROM write_offs WHERE id = $1 FOR UPDATE', [req.params.id]);
    const writeOff = woRes.rows[0];

    // ЗАЩИТА: Модератор/кладовщик может работать только со своим отделом
        if (req.user.role !== 'admin' && req.user.department_id !== writeOff.department_id) {
            await client.query('ROLLBACK');
            return res.status(403).json({ error: 'У вас нет прав на обработку заявок другого отдела' });
        }
    
    if (!writeOff) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Запрос не найден' });
    }
    if (writeOff.status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Можно изменить только ожидающие запросы' });
    }

    if (status === 'approved') {
      // 2. Блокируем строку инвентаря
      const itemRes = await client.query(
        'SELECT quantity FROM inventory WHERE code = $1 AND department_id = $2 FOR UPDATE', 
        [writeOff.item_code, writeOff.department_id]
      );
      
      if (itemRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Позиция на складе уже удалена' });
      }
      const item = itemRes.rows[0];
      if (item.quantity < writeOff.quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Недостаточно на складе. Доступно: ${item.quantity}` });
      }

      // 3. Обновляем остатки и статус
      await client.query(
        'UPDATE inventory SET quantity = quantity - $1, updated_at = CURRENT_TIMESTAMP WHERE code = $2 AND department_id = $3',
        [writeOff.quantity, writeOff.item_code, writeOff.department_id]
      );
      await client.query(
        'UPDATE write_offs SET status = $1, resolved_at = CURRENT_TIMESTAMP WHERE id = $2', 
        [status, req.params.id]
      );

      // 4. Привязываем оборудование (тоже внутри транзакции)
      if (writeOff.equipment_id) {
        const existingLink = await client.query(
          'SELECT 1 FROM inventory_equipment WHERE inventory_code = $1 AND department_id = $2 AND equipment_id = $3',
          [writeOff.item_code, writeOff.department_id, writeOff.equipment_id]
        );
        if (existingLink.rows.length === 0) {
          await client.query(
            'INSERT INTO inventory_equipment (inventory_code, department_id, equipment_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [writeOff.item_code, writeOff.department_id, writeOff.equipment_id]
          );
        }
      }
    } else {
      // Для отклонения просто меняем статус
      await client.query(
        'UPDATE write_offs SET status = $1, resolved_at = CURRENT_TIMESTAMP WHERE id = $2', 
        [status, req.params.id]
      );
    }

    await client.query('COMMIT');
    res.json({ ok: true });

  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('Ошибка обработки списания:', err);
    res.status(500).json({ error: 'Ошибка обработки списания' });
  } finally {
    if (client) client.release();
  }
});

// Отчёт – теперь с фильтром по отделу
router.get('/report', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), async (req, res) => {
  try {
    const year = req.query.year || new Date().getFullYear();

    // Базовое условие по отделу
    let deptCondition = '';
    let deptParam = null;
    if (req.user.role !== 'admin') {
      deptCondition = ' AND wo.department_id = $2';
      deptParam = req.user.department_id;
    }

    // Monthly
    let monthlyQuery = `
      SELECT EXTRACT(MONTH FROM requested_at) as month,
             SUM(quantity) as total_quantity,
             COUNT(*) as count_requests
      FROM write_offs wo
      WHERE status = 'approved' AND EXTRACT(YEAR FROM requested_at) = $1
    `;
    if (deptParam) {
      monthlyQuery += deptCondition;
    }
    monthlyQuery += ' GROUP BY month ORDER BY month';
    const monthlyParams = [year];
    if (deptParam) monthlyParams.push(deptParam);
    const monthly = await pool.query(monthlyQuery, monthlyParams);

    // ByEquipment
    let equipQuery = `
      SELECT eq.name AS equipment, SUM(wo.quantity) AS total_quantity, COUNT(*) AS count_requests
      FROM write_offs wo
      LEFT JOIN equipment eq ON wo.equipment_id = eq.id
      WHERE wo.status = 'approved' AND EXTRACT(YEAR FROM wo.requested_at) = $1
    `;
    if (deptParam) {
      equipQuery += deptCondition;
    }
    equipQuery += ' GROUP BY eq.name ORDER BY total_quantity DESC';
    const equipParams = [year];
    if (deptParam) equipParams.push(deptParam);
    const byEquipment = await pool.query(equipQuery, equipParams);

    // Details
    let detailsQuery = `
  SELECT wo.id, wo.item_code, wo.item_name, wo.quantity, wo.unit,
         eq.name AS equipment_name, i.model AS model,
         wo.requested_by,
         u.display_name AS requester_display_name,
         wo.requested_at, wo.status, wo.resolved_at, wo.comment
  FROM write_offs wo
  LEFT JOIN equipment eq ON wo.equipment_id = eq.id
  LEFT JOIN inventory i ON wo.item_code = i.code AND wo.department_id = i.department_id
  LEFT JOIN users u ON wo.requested_by = u.username OR wo.requested_by = u.display_name
  WHERE EXTRACT(YEAR FROM wo.requested_at) = $1
`;
if (deptParam) {
  detailsQuery += deptCondition;
}
detailsQuery += ' ORDER BY wo.requested_at DESC';
const detailsParams = [year];
if (deptParam) detailsParams.push(deptParam);
const details = await pool.query(detailsQuery, detailsParams);
    
    res.json({ year, monthly: monthly.rows, byEquipment: byEquipment.rows, details: details.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка формирования отчёта' });
  }
});

router.delete('/:id', authMiddleware, requireRole('admin', 'moderator'), async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM write_offs WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Заявка не найдена' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка удаления заявки' });
  }
});

module.exports = router;
