const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');

router.get('/new-writeoff-report', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), async (req, res) => {
  try {
    const { from, to, department_id, equipment_id } = req.query;
    
    if (!from || !to) return res.status(400).json({ error: 'Укажите период' });

    // Базовые условия: только подтвержденные и за период
    let whereClause = ` WHERE wo.status = 'approved' AND wo.requested_at >= $1 AND wo.requested_at <= $2 `;
    const params = [from, to + ' 23:59:59'];
    let paramCount = 3;

    if (department_id) {
      whereClause += ` AND wo.department_id = $${paramCount++}`;
      params.push(department_id);
    }
    if (equipment_id) {
      whereClause += ` AND wo.equipment_id = $${paramCount++}`;
      params.push(equipment_id);
    }

    // 1. Общие метрики
    const metricsRes = await pool.query(`
      SELECT 
        COUNT(*) as total_requests,
        COALESCE(SUM(wo.quantity), 0) as total_qty,
        COALESCE(AVG(wo.quantity), 0) as avg_per_request
      FROM write_offs wo ${whereClause}
    `, params);

    // 2. Динамика по дням
    const byDayRes = await pool.query(`
      SELECT TO_CHAR(wo.requested_at, 'YYYY-MM-DD') as day, SUM(wo.quantity) as total_qty
      FROM write_offs wo ${whereClause}
      GROUP BY day ORDER BY day ASC
    `, params);

    // 3. Расход по оборудованию (Сводка)
    const byEquipRes = await pool.query(`
      SELECT eq.name as equipment_name, SUM(wo.quantity) as total_qty, COUNT(wo.id) as count_requests
      FROM write_offs wo
      LEFT JOIN equipment eq ON wo.equipment_id = eq.id
      ${whereClause}
      GROUP BY eq.name ORDER BY total_qty DESC
    `, params);

    // 4. Детализация по оборудованию и запчастям (САМОЕ ГЛАВНОЕ)
    const detailsEquipRes = await pool.query(`
      SELECT 
        eq.name as equipment_name, 
        wo.item_code, 
        wo.item_name, 
        wo.unit,
        SUM(wo.quantity) as total_qty
      FROM write_offs wo
      LEFT JOIN equipment eq ON wo.equipment_id = eq.id
      ${whereClause}
      GROUP BY eq.name, wo.item_code, wo.item_name, wo.unit
      ORDER BY eq.name, total_qty DESC
    `, params);

    // 5. ТОП 5 запчастей
    const topItemsRes = await pool.query(`
      SELECT wo.item_name, SUM(wo.quantity) as total_qty
      FROM write_offs wo ${whereClause}
      GROUP BY wo.item_name ORDER BY total_qty DESC LIMIT 5
    `, params);

    res.json({
      metrics: metricsRes.rows[0],
      byDay: byDayRes.rows,
      byEquip: byEquipRes.rows,
      detailsEquip: detailsEquipRes.rows,
      topItems: topItemsRes.rows
    });

  } catch (err) {
    console.error('Ошибка отчета:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

module.exports = router;
