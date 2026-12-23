const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');
const multer = require('multer');
const XLSX = require('xlsx');
const path = require('path');
const fs = require('fs');
const upload = multer({ // для таблиц
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

// ---------- Вспомогательные функции ----------
async function getOrCreateTypeId(typeName) {
  if (!typeName || !typeName.trim()) return null;
  const name = typeName.trim();
  let res = await pool.query('SELECT id FROM part_types WHERE name = $1', [name]);
  if (res.rows.length === 0) {
    res = await pool.query('INSERT INTO part_types (name) VALUES ($1) RETURNING id', [name]);
  }
  return res.rows[0].id;
}

// Сохранение связей many-to-many для позиции
async function saveEquipmentLinks(client, code, departmentId, equipmentIds) {
  await client.query('DELETE FROM inventory_equipment WHERE inventory_code = $1 AND department_id = $2', [code, departmentId]);
  if (equipmentIds && equipmentIds.length > 0) {
    const values = equipmentIds.map((_, i) => `($1, $2, $${i + 3})`).join(', ');
    await client.query(`
      INSERT INTO inventory_equipment (inventory_code, department_id, equipment_id)
      VALUES ${values}
      ON CONFLICT DO NOTHING
    `, [code, departmentId, ...equipmentIds]);
  }
}

async function getOrCreateEquipmentId(equipName) {
  if (!equipName || !equipName.trim()) return null;
  const name = equipName.trim();
  let res = await pool.query('SELECT id FROM equipment WHERE name = $1', [name]);
  if (res.rows.length === 0) {
    res = await pool.query('INSERT INTO equipment (name) VALUES ($1) RETURNING id', [name]);
  }
  return res.rows[0].id;
}

// Middleware для определения доступного отдела
function resolveDepartment(req, res, next) {
  const role = req.user?.role;
  const userDept = req.user?.department_id;

  if (role === 'admin') {
    req.allowedDepartmentId = req.query.department_id || req.body.department_id || null;
  } else {
    req.allowedDepartmentId = userDept;
  }
  next();
}

router.get('/', authMiddleware, async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 50;
    const offset = (page - 1) * limit;

    const { search, type_id, equipment, department_id, sort, direction } = req.query;

// Белый список сортируемых колонок (защита от SQL-инъекций)
const sortMap = {
    code:     'i.code',
    name:     'i.name',
    model:    'i.model',
    type:     'i.type_id',
    quantity: 'i.quantity',
    date:     'i.date'
};
const sortCol = sortMap[sort] || 'i.code';
const sortDir = String(direction || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

    let queryBase = `FROM inventory i WHERE 1=1`;
    let countBase = `FROM inventory i WHERE 1=1`;
    
    const params = [];       
    let paramCount = 1;

    // 1. Фильтр по отделу
    if (req.user.role !== 'admin') {
      queryBase += ` AND i.department_id = $${paramCount}`;
      countBase += ` AND i.department_id = $${paramCount}`;
      params.push(req.user.department_id);
      paramCount++;
    } else if (department_id) {
      queryBase += ` AND i.department_id = $${paramCount}`;
      countBase += ` AND i.department_id = $${paramCount}`;
      params.push(department_id);
      paramCount++;
    }

    // 2. Поиск
    if (search) {
      queryBase += ` AND (i.code ILIKE $${paramCount} OR i.name ILIKE $${paramCount} OR i.model ILIKE $${paramCount})`;
      countBase += ` AND (i.code ILIKE $${paramCount} OR i.name ILIKE $${paramCount} OR i.model ILIKE $${paramCount})`;
      params.push(`%${search}%`);
      paramCount++;
    }

    // 3. Фильтр по типу
    if (type_id) {
      queryBase += ` AND i.type_id = $${paramCount}`;
      countBase += ` AND i.type_id = $${paramCount}`;
      params.push(type_id);
      paramCount++;
    }

    // 4. Фильтр по оборудованию
    if (equipment) {
      queryBase += ` AND EXISTS (
        SELECT 1 FROM inventory_equipment ie 
        JOIN equipment eq ON ie.equipment_id = eq.id 
        WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id AND eq.name ILIKE $${paramCount}
      )`;
      countBase += ` AND EXISTS (
        SELECT 1 FROM inventory_equipment ie 
        JOIN equipment eq ON ie.equipment_id = eq.id 
        WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id AND eq.name ILIKE $${paramCount}
      )`;
      params.push(`%${equipment}%`);
      paramCount++;
    }

    // ОДИН ЗАПРОС для статистики и подсчета общего количества (без дубликатов переменных)
    const statsRes = await pool.query(`
      SELECT 
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE quantity <= 2) as low,
        MAX(date) as last_date,
        COUNT(*) FILTER (WHERE unit = 'ШТ') as total_pcs,
        COALESCE(SUM(quantity) FILTER (WHERE unit = 'ШТ'), 0) as qty_pcs,
        COUNT(*) FILTER (WHERE unit = 'М') as total_m,
        COALESCE(SUM(quantity) FILTER (WHERE unit = 'М'), 0) as qty_m
      ${countBase}
    `, params);

    const totalItems = parseInt(statsRes.rows[0].total, 10);
    const stats = statsRes.rows[0];

    // Получаем данные для текущей страницы (с форматированием даты)
    const queryData = `
      SELECT 
        i.code, i.name, i.model, i.type_id, i.location, i.unit, i.quantity, i.department_id,
        TO_CHAR(i.date, 'DD.MM.YYYY') as date,
        (
          SELECT STRING_AGG(eq.name, ', ') 
          FROM inventory_equipment ie 
          JOIN equipment eq ON ie.equipment_id = eq.id 
          WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id
        ) as equipment_name
           ${queryBase} 
      ORDER BY ${sortCol} ${sortDir} NULLS LAST
      LIMIT $${paramCount} OFFSET $${paramCount + 1}`;
    
    const dataParams = [...params, limit, offset];
    const result = await pool.query(queryData, dataParams);

    res.json({
      data: result.rows,
      totalItems,
      page: page,
      totalPages: Math.ceil(totalItems / limit),
      stats: stats
    });

  } catch (err) {
    console.error('Ошибка получения инвентаря:', err);
    res.status(500).json({ error: 'Ошибка сервера: ' + err.message });
  }
});

// ---------- GET /export-excel ----------
router.get('/export-excel', authMiddleware, resolveDepartment, async (req, res) => {
  try {
    let query = `
      SELECT i.code, i.name, i.model, i.location, i.unit, i.quantity,
             TO_CHAR(i.date, 'DD.MM.YYYY') AS date,
             pt.name AS type_name,
             (SELECT STRING_AGG(e2.name, '; ' ORDER BY e2.name) 
              FROM inventory_equipment ie 
              JOIN equipment e2 ON ie.equipment_id = e2.id 
              WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id) AS equipment_name
      FROM inventory i
      LEFT JOIN part_types pt ON i.type_id = pt.id
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (req.allowedDepartmentId) {
      query += ` AND i.department_id = $${paramIndex++}`;
      params.push(req.allowedDepartmentId);
    }

    if (req.query.equipment) {
      query += ` AND EXISTS (
        SELECT 1 FROM inventory_equipment ie 
        JOIN equipment e2 ON ie.equipment_id = e2.id 
        WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id 
        AND e2.name ILIKE $${paramIndex++}
      )`;
      params.push(`%${req.query.equipment}%`);
    }

    if (req.query.search) {
    query += ` AND (i.code ILIKE $${paramIndex} OR i.name ILIKE $${paramIndex} OR i.model ILIKE $${paramIndex})`;
    params.push(`%${req.query.search}%`);
    paramIndex++;
}
if (req.query.type_id) {
    query += ` AND i.type_id = $${paramIndex++}`;
    params.push(req.query.type_id);
}

    query += ' ORDER BY i.updated_at DESC';
    const result = await pool.query(query, params);

    const data = result.rows.map(item => ({
      'Код': item.code,
      'Наименование': item.name,
      'Модель': item.model,
      'Тип': item.type_name || '',
      'Оборудование': item.equipment_name || '',
      'Расположение': item.location,
      'Ед.изм.': item.unit,
      'Количество': item.quantity,
      'Дата': item.date
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Склад');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename=warehouse.xlsx');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка экспорта Excel' });
  }
});

// ---------- GET /export-csv ----------
router.get('/export-csv', authMiddleware, resolveDepartment, async (req, res) => {
  try {
    let query = `
      SELECT i.code, i.name, i.model, i.location, i.unit, i.quantity,
             TO_CHAR(i.date, 'DD.MM.YYYY') AS date,
             pt.name AS type_name,
             (SELECT STRING_AGG(e2.name, '; ' ORDER BY e2.name) 
              FROM inventory_equipment ie 
              JOIN equipment e2 ON ie.equipment_id = e2.id 
              WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id) AS equipment_name
      FROM inventory i
      LEFT JOIN part_types pt ON i.type_id = pt.id
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (req.allowedDepartmentId) {
      query += ` AND i.department_id = $${paramIndex++}`;
      params.push(req.allowedDepartmentId);
    }
    if (req.query.search) {
      query += ` AND (i.code ILIKE $${paramIndex} OR i.name ILIKE $${paramIndex} OR i.model ILIKE $${paramIndex})`;
      params.push(`%${req.query.search}%`);
      paramIndex++;
    }
    if (req.query.type_id) {
      query += ` AND i.type_id = $${paramIndex++}`;
      params.push(req.query.type_id);
    }
    if (req.query.equipment) {
      query += ` AND EXISTS (
        SELECT 1 FROM inventory_equipment ie 
        JOIN equipment e2 ON ie.equipment_id = e2.id 
        WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id 
        AND e2.name ILIKE $${paramIndex++}
      )`;
      params.push(`%${req.query.equipment}%`);
    }

    query += ' ORDER BY i.code ASC';
    const result = await pool.query(query, params);

    const headers = ['Код', 'Наименование', 'Модель', 'Тип', 'Оборудование', 'Расположение', 'Ед.изм.', 'Количество', 'Дата'];
    const rows = result.rows.map(item => [
      item.code, item.name, item.model || '', item.type_name || '',
      item.equipment_name || '', item.location || '', item.unit, item.quantity, item.date
    ]);

    const csv = [headers, ...rows]
      .map(row => row.map(c => {
        let str = String(c);
        if (str.includes(';') || str.includes('"') || str.includes('\n')) {
          str = '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
      }).join(';'))
      .join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=warehouse.csv');
    res.send('\uFEFF' + csv);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка экспорта CSV' });
  }
});

// ---------- GET /:code (одна позиция) ----------
router.get('/:code', async (req, res) => {
  try {
    const { code } = req.params;

    let result = await pool.query(`
      SELECT i.code, i.department_id, i.name, i.model, i.type_id,
             i.location, i.unit, i.quantity,
             TO_CHAR(i.date, 'DD.MM.YYYY') AS date,
             i.created_at, i.updated_at,
             pt.name AS type_name,
             (SELECT STRING_AGG(e2.name, '; ' ORDER BY e2.name) 
              FROM inventory_equipment ie 
              JOIN equipment e2 ON ie.equipment_id = e2.id 
              WHERE ie.inventory_code = i.code AND ie.department_id = i.department_id) AS equipment_name
      FROM inventory i
      LEFT JOIN part_types pt ON i.type_id = pt.id
      WHERE i.code = $1
      ORDER BY i.department_id
      LIMIT 1
    `, [code]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Позиция с таким кодом не найдена' });
    }

    const equipQuery = await pool.query(
      'SELECT equipment_id FROM inventory_equipment WHERE inventory_code = $1 AND department_id = $2',
      [code, result.rows[0].department_id]
    );
    result.rows[0].equipment_ids = equipQuery.rows.map(r => r.equipment_id);

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка получения данных' });
  }
});

// ---------- POST / (добавление/обновление) ----------
// Обновление позиции (Редактирование)
router.put('/:code', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), async (req, res) => {
  const { code } = req.params;
  const { name, model, type_id, equipment_ids, location, unit, quantity, date, department_id } = req.body;

  // Конвертируем дату из ДД.ММ.ГГГГ в ГГГГ-ММ-ДД для PostgreSQL
  let dbDate = date;
  if (date && date.includes('.')) {
      const parts = date.split('.');
      if (parts.length === 3) dbDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
  }

  // Если department_id не пришел, берем дефолтный или 1
  const deptId = department_id || (req.user.role === 'admin' ? 1 : req.user.department_id);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Обновляем саму позицию
    const result = await client.query(`
      UPDATE inventory 
      SET name = $1, model = $2, type_id = $3, location = $4, 
          unit = $5, quantity = $6, date = $7, updated_at = CURRENT_TIMESTAMP
      WHERE code = $8 AND department_id = $9
      RETURNING code
    `, [name, model, type_id || null, location, unit, quantity, dbDate, code, deptId]);

    if (result.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Позиция не найдена в вашем отделе' });
    }

    // 2. Обновляем связи с оборудованием через готовую функцию
    if (Array.isArray(equipment_ids)) {
      await saveEquipmentLinks(client, code, deptId, equipment_ids);
    }

    await client.query('COMMIT');
    res.json({ ok: true, code });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Ошибка обновления позиции:', err);
    res.status(500).json({ error: 'Ошибка обновления: ' + err.message });
  } finally {
    client.release();
  }
});



// ---------- POST /bulk ----------
router.post('/bulk', authMiddleware, resolveDepartment, async (req, res) => {
  try {
    const items = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Ожидается непустой массив' });
    }

    let departmentId = req.allowedDepartmentId || req.body.department_id || 1;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(`
          INSERT INTO inventory (code, department_id, name, model, type_id, location, unit, quantity, date, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8, TO_DATE($9, 'DD.MM.YYYY'), CURRENT_TIMESTAMP)
          ON CONFLICT (code, department_id) DO UPDATE SET
            name = EXCLUDED.name, model = EXCLUDED.model, type_id = EXCLUDED.type_id,
            location = EXCLUDED.location,
            unit = EXCLUDED.unit, quantity = EXCLUDED.quantity, date = EXCLUDED.date,
            updated_at = CURRENT_TIMESTAMP
        `, [item.code, departmentId, item.name, item.model, item.type_id || null, item.location, item.unit, item.quantity, item.date]);

        if (item.equipment_ids && item.equipment_ids.length > 0) {
          await saveEquipmentLinks(client, item.code, departmentId, item.equipment_ids);
        }
      }
      await client.query('COMMIT');
      res.json({ ok: true, count: items.length });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка массового сохранения' });
  }
});

// ---------- DELETE /:code ----------
router.delete('/:code', authMiddleware, resolveDepartment, async (req, res) => {
  try {
    const departmentId = req.allowedDepartmentId;
    if (!departmentId) return res.status(400).json({ error: 'Не указан отдел' });
    const result = await pool.query('DELETE FROM inventory WHERE code = $1 AND department_id = $2 RETURNING code', [req.params.code, departmentId]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Не найдено' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка удаления' });
  }
});

// ---------- DELETE / ----------
router.delete('/', authMiddleware, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Только для администратора' });
  try {
    await pool.query('DELETE FROM inventory');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка очистки' });
  }
});

// ---------- ИМПОРТ CSV ----------
router.post('/import-csv', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });

    let departmentId;
    if (req.user.role === 'admin') {
      departmentId = req.body.department_id || req.user.department_id || 1;
    } else {
      departmentId = req.user.department_id || 1;
    }

    const csvText = req.file.buffer.toString('utf-8');
    const lines = csvText.split(/\r?\n/).filter(line => line.trim() !== '');
    const MAX_ROWS = 10000;
    if (lines.length - 1 > MAX_ROWS) {
      return res.status(400).json({ error: `Слишком большой файл. Максимум ${MAX_ROWS} строк данных.` });
    }
    if (lines.length < 2) return res.status(400).json({ error: 'Файл пуст или содержит только заголовок' });

    const header = lines[0].split(';');
    const idx = (name) => header.findIndex(h => h.trim().toLowerCase() === name.toLowerCase());
    const codeIndex   = idx('код');
    const nameIndex   = idx('наименование');
    const modelIndex  = idx('модель');
    const typeIndex   = idx('тип');
    const equipIndex  = idx('оборудование');
    const locIndex    = idx('расположение');
    const unitIndex   = idx('ед.изм.');
    const qtyIndex    = idx('количество');
    const dateIndex   = idx('дата');

    if (codeIndex === -1 || nameIndex === -1 || unitIndex === -1 || qtyIndex === -1 || dateIndex === -1) {
      return res.status(400).json({ error: 'Обязательные колонки: Код, Наименование, Ед.изм., Количество, Дата' });
    }

    const items = [];
    const skipped = [];

    const parseDate = (raw) => {
      raw = raw.trim();
      let parts;
      if (raw.includes('.')) parts = raw.split('.');
      else if (raw.includes('-')) parts = raw.split('-');
      else if (raw.includes('/')) parts = raw.split('/');
      else return null;
      if (parts.length !== 3) return null;

      let day, month, year;
      if (parts[0].length === 4) { year = parts[0]; month = parts[1]; day = parts[2]; }
      else if (parts[2].length === 4) { day = parts[0]; month = parts[1]; year = parts[2]; }
      else return null;

      const d = parseInt(day,10), m = parseInt(month,10), y = parseInt(year,10);
      if (isNaN(d)||isNaN(m)||isNaN(y)) return null;
      if (d<1||d>31||m<1||m>12||y<2000||y>2099) return null;
      return `${String(d).padStart(2,'0')}.${String(m).padStart(2,'0')}.${y}`;
    };

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(';');
      if (cols.length < Math.max(codeIndex,nameIndex,unitIndex,qtyIndex,dateIndex)+1) {
        skipped.push({ line: i+1, reason: 'Недостаточно колонок' });
        continue;
      }

      const code = (cols[codeIndex] || '').trim();
      const name = (cols[nameIndex] || '').trim();
      if (!code || !name) {
        skipped.push({ line: i+1, reason: 'Пустой код или наименование' });
        continue;
      }

      const model    = modelIndex >= 0 ? (cols[modelIndex] || '').trim() : '';
      const typeName = typeIndex >= 0 ? (cols[typeIndex] || '').trim() : 'Прочее';
      const rawEquip = equipIndex >= 0 ? (cols[equipIndex] || '').trim() : '';
      const equipNames = rawEquip ? rawEquip.split(';').map(s => s.trim()).filter(Boolean) : [];
      const equipmentIds = [];
      for (const name of equipNames) {
        const id = await getOrCreateEquipmentId(name);
        equipmentIds.push(id);
      }
      const location = locIndex >= 0 ? (cols[locIndex] || '').trim() : '';
      const unit     = (cols[unitIndex] || '').trim();
      const qtyRaw   = (cols[qtyIndex] || '').replace(',', '.').replace(/\s/g, '');
      const dateRaw  = (cols[dateIndex] || '').trim();

      if (!unit || !qtyRaw || !dateRaw) {
        skipped.push({ line: i+1, reason: 'Пустая ед.изм., количество или дата' });
        continue;
      }

      const quantity = parseFloat(qtyRaw);
      if (isNaN(quantity) || quantity < 0) {
        skipped.push({ line: i+1, reason: `Некорректное количество: ${qtyRaw}` });
        continue;
      }

      const formattedDate = parseDate(dateRaw);
      if (!formattedDate) {
        skipped.push({ line: i+1, reason: `Некорректная дата: ${dateRaw}` });
        continue;
      }

      const typeId = await getOrCreateTypeId(typeName || 'Прочее');
   
      items.push({
        code, name, model,
        type_id: typeId,
        equipment_ids: equipmentIds,
        location,
        unit,
        quantity,
        date: formattedDate
      });
    }

    if (items.length === 0) {
      return res.status(400).json({ error: 'Не удалось извлечь ни одной корректной записи', skipped });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(`
          INSERT INTO inventory (code, department_id, name, model, type_id, location, unit, quantity, date, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8, TO_DATE($9, 'DD.MM.YYYY'), CURRENT_TIMESTAMP)
          ON CONFLICT (code, department_id) DO UPDATE SET
            name = EXCLUDED.name, model = EXCLUDED.model, type_id = EXCLUDED.type_id,
            location = EXCLUDED.location,
            unit = EXCLUDED.unit, quantity = EXCLUDED.quantity, date = EXCLUDED.date,
            updated_at = CURRENT_TIMESTAMP
        `, [item.code, departmentId, item.name, item.model, item.type_id || null, item.location, item.unit, item.quantity, item.date]);

        if (item.equipment_ids && item.equipment_ids.length > 0) {
          await saveEquipmentLinks(client, item.code, departmentId, item.equipment_ids);
        }
      }
      await client.query('COMMIT');
      res.json({ ok: true, count: items.length, skippedCount: skipped.length });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка импорта CSV' });
  }
});

// ---------- ИМПОРТ EXCEL ----------
router.post('/import-excel', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });

    let departmentId;
    if (req.user.role === 'admin') {
      departmentId = req.body.department_id || req.user.department_id || 1;
    } else {
      departmentId = req.user.department_id || 1;
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const rawData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: false, dateNF: 'dd"."mm"."yyyy' });
    const MAX_ROWS = 10000;
    if (rawData.length - 1 > MAX_ROWS) {
      return res.status(400).json({ error: `Слишком большой файл. Максимум ${MAX_ROWS} строк данных.` });
    }
    if (rawData.length < 2) return res.status(400).json({ error: 'Файл пуст или содержит только заголовок' });

    const header = rawData[0].map(h => String(h).trim().toLowerCase());

    const findIndex = (keywords) => header.findIndex(h => keywords.some(k => h.includes(k)));

    const codeIndex   = findIndex(['код']);
    const nameIndex   = findIndex(['наименован', 'назван', 'имя']);
    const modelIndex  = findIndex(['модель', 'артикул']);
    const typeIndex   = findIndex(['тип']);
    const equipIndex  = findIndex(['оборудован', 'станок']);
    const locIndex    = findIndex(['расположен', 'местоположен', 'ячейк', 'стеллаж']);
    const unitIndex   = findIndex(['ед.изм', 'единиц', 'измерен']);
    const qtyIndex    = findIndex(['количеств', 'кол-во', 'остаток']);
    const dateIndex   = findIndex(['дат']);

    if (codeIndex === -1 || nameIndex === -1 || unitIndex === -1 || qtyIndex === -1 || dateIndex === -1) {
      return res.status(400).json({ error: 'Обязательные столбцы не найдены...' });
    }

    const items = [];
    const skipped = [];

    const parseDate = (raw) => {
      const str = String(raw).trim();
      let parts;
      if (str.includes('.')) parts = str.split('.');
      else if (str.includes('-')) parts = str.split('-');
      else if (str.includes('/')) parts = str.split('/');
      else return null;

      if (parts && parts.length === 3) {
        let day, month, year;
        if (parts[0].length === 4) { year = parts[0]; month = parts[1]; day = parts[2]; }
        else if (parts[2].length === 4) { day = parts[0]; month = parts[1]; year = parts[2]; }
        else { month = parts[0]; day = parts[1]; year = parts[2]; if (year.length === 2) year = '20' + year; }

        const d = parseInt(day,10), m = parseInt(month,10), y = parseInt(year,10);
        if (!isNaN(d) && !isNaN(m) && !isNaN(y) &&
            d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 2000 && y <= 2099) {
          return `${String(d).padStart(2,'0')}.${String(m).padStart(2,'0')}.${y}`;
        }
      }
      return null;
    };

    for (let i = 1; i < rawData.length; i++) {
      const row = rawData[i];
      const code = String(row[codeIndex] || '').trim();
      const name = String(row[nameIndex] || '').trim();
      if (!code || !name) { skipped.push({ row: i+1, reason: 'Пустой код или наименование' }); continue; }

      const model    = modelIndex >= 0 ? String(row[modelIndex] || '').trim() : '';
      const typeName = typeIndex >= 0 ? String(row[typeIndex] || '').trim() : 'Прочее';

      const rawEquip = equipIndex >= 0 ? String(row[equipIndex] || '').trim() : '';
      const equipNames = rawEquip ? rawEquip.split(';').map(s => s.trim()).filter(Boolean) : [];
      const equipmentIds = [];
      for (const eqName of equipNames) {
        const id = await getOrCreateEquipmentId(eqName);
        equipmentIds.push(id);
      }

      const location = locIndex >= 0 ? String(row[locIndex] || '').trim() : '';
      const unit     = String(row[unitIndex] || '').trim();
      const qtyRaw   = String(row[qtyIndex] || '').replace(',', '.').replace(/\s/g, '');
      const dateRaw  = String(row[dateIndex] || '').trim();

      if (!unit || !qtyRaw || !dateRaw) { skipped.push({ row: i+1, reason: 'Пустые обязательные поля' }); continue; }
      const quantity = parseFloat(qtyRaw);
      if (isNaN(quantity) || quantity < 0) { skipped.push({ row: i+1, reason: `Некорректное количество: ${qtyRaw}` }); continue; }

      const formattedDate = parseDate(dateRaw);
      if (!formattedDate) { skipped.push({ row: i+1, reason: `Некорректная дата: ${dateRaw}` }); continue; }

      const typeId = await getOrCreateTypeId(typeName || 'Прочее');

      items.push({
        code, name, model,
        type_id: typeId,
        equipment_ids: equipmentIds,
        location,
        unit,
        quantity,
        date: formattedDate
      });
    }

    if (items.length === 0) {
      return res.status(400).json({ error: 'Не удалось извлечь корректные записи', skipped });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        await client.query(`
          INSERT INTO inventory (code, department_id, name, model, type_id, location, unit, quantity, date, updated_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8, TO_DATE($9, 'DD.MM.YYYY'), CURRENT_TIMESTAMP)
          ON CONFLICT (code, department_id) DO UPDATE SET
            name = EXCLUDED.name, model = EXCLUDED.model, type_id = EXCLUDED.type_id,
            location = EXCLUDED.location,
            unit = EXCLUDED.unit, quantity = EXCLUDED.quantity, date = EXCLUDED.date,
            updated_at = CURRENT_TIMESTAMP
        `, [item.code, departmentId, item.name, item.model, item.type_id || null, item.location, item.unit, item.quantity, item.date]);

        if (item.equipment_ids && item.equipment_ids.length > 0) {
          await saveEquipmentLinks(client, item.code, departmentId, item.equipment_ids);
        }
      }
      await client.query('COMMIT');
      res.json({ ok: true, count: items.length, skippedCount: skipped.length });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка импорта Excel' });
  }
});

module.exports = router;
