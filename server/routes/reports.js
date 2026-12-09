const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');

router.get('/writeoffs-extended', authMiddleware, requireRole('admin', 'moderator', 'storekeeper'), async (req, res) => {
  try {
    const { from, to, department_id, status, equipment_id } = req.query;
    
    let baseWhere = ` WHERE wo.requested_at >= $1 AND wo.requested_at <= $2 `;
    const params = [from, to + ' 23:59:59'];
    let paramCount = 3;

    if (department_id) {
      baseWhere += ` AND wo.department_id = $${paramCount++}`;
      params.push(department_id);
    }
    if (status) {
      baseWhere += ` AND wo.status = $${paramCount++}`;
      params.push(status);
    }
    if (equipment_id) {
      baseWhere += ` AND wo.equipment_id = $${paramCount++}`;
      params.push(equipment_id);
    }

    // 1. Метрики (всего, количество, среднее)
    const metricsRes = await pool.query(`
      SELECT 
        COUNT(*) as total_count,
        COALESCE(SUM(wo.quantity), 0) as total_qty,
        COALESCE(AVG(wo.quantity), 0) as avg_per_day
      FROM write_offs wo
      ${baseWhere} AND wo.status = 'approved'
    `, params);

    // 2. Детализация (для таблицы)
    const detailsRes = await pool.query(`
      SELECT 
        wo.id, wo.requested_at, wo.item_code, wo.item_name, wo.quantity, 
        wo.unit, wo.status, eq.name as equipment_name, d.name as department_name
      FROM write_offs wo
      LEFT JOIN equipment eq ON wo.equipment_id = eq.id
      LEFT JOIN departments d ON wo.department_id = d.id
      ${baseWhere}
      ORDER BY wo.requested_at DESC
    `, params);

    // 3. Сводка по оборудованию и запчастям (САМОЕ ВАЖНОЕ ДЛЯ ТЕБЯ)
    const equipDetailsRes = await pool.query(`
      SELECT 
        eq.name as equipment_name,
        wo.item_code,
        wo.item_name,
        wo.unit,
        SUM(wo.quantity) as total_qty
      FROM write_offs wo
      LEFT JOIN equipment eq ON wo.equipment_id = eq.id
      ${baseWhere} AND wo.status = 'approved'
      GROUP BY eq.name, wo.item_code, wo.item_name, wo.unit
      ORDER BY eq.name, total_qty DESC
    `, params);

    // 4. Данные для графиков (ежедневно, по месяцам, по отделам)
    const byDayRes = await pool.query(`
      SELECT TO_CHAR(wo.requested_at, 'YYYY-MM-DD') as day, SUM(wo.quantity) as total_qty
      FROM write_offs wo ${baseWhere} AND wo.status = 'approved'
      GROUP BY day ORDER BY day
    `, params);

    res.json({
      metrics: metricsRes.rows[0],
      details: detailsRes.rows,
      byEquipmentDetails: equipDetailsRes.rows,
      byDay: byDayRes.rows
    });

  } catch (err) {
    console.error('Ошибка отчета:', err);
    res.status(500).json({ error: 'Ошибка формирования отчета' });
  }
});

module.exports = router;
