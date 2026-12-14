const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Получение статистики для личного кабинета
router.get('/stats', authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;
        const username = req.user.username;
        const role = req.user.role;
        const deptId = req.user.department_id;

        // 1. Статистика по заявкам текущего пользователя
        const myStatsRes = await pool.query(`
            SELECT 
                COUNT(*) as total_requests,
                COUNT(*) FILTER (WHERE status = 'pending') as pending_requests,
                COUNT(*) FILTER (WHERE status = 'approved') as approved_requests,
                COALESCE(SUM(quantity) FILTER (WHERE status = 'approved'), 0) as total_items
            FROM write_offs
            WHERE requested_by = $1 OR requested_by = $2
        `, [username, req.user.display_name || username]);

        let myStats = myStatsRes.rows[0];

        // 2. Последние 10 списаний этого пользователя
        const recentRes = await pool.query(`
            SELECT wo.id, wo.item_code, wo.item_name, wo.quantity, wo.unit, 
                   wo.status, wo.requested_at, eq.name as equipment_name
            FROM write_offs wo
            LEFT JOIN equipment eq ON wo.equipment_id = eq.id
            WHERE wo.requested_by = $1 OR wo.requested_by = $2
            ORDER BY wo.requested_at DESC
            LIMIT 10
        `, [username, req.user.display_name || username]);

        // 3. Дополнительная статистика для Админов и Кладовщиков
        let managerStats = null;
        if (['admin', 'moderator', 'storekeeper'].includes(role)) {
            let globalWhere = role === 'admin' ? '' : ` WHERE department_id = ${deptId}`;
            
            const globalStatsRes = await pool.query(`
                SELECT 
                    COUNT(*) FILTER (WHERE status = 'pending') as global_pending,
                    COALESCE(SUM(quantity) FILTER (WHERE status = 'approved'), 0) as global_written_off
                FROM write_offs ${globalWhere}
            `);

            const inventoryRes = await pool.query(`
                SELECT COUNT(*) as total_items, COALESCE(SUM(quantity), 0) as total_qty
                FROM inventory ${role === 'admin' ? '' : `WHERE department_id = ${deptId}`}
            `);

            managerStats = {
                globalPending: parseInt(globalStatsRes.rows[0].global_pending),
                globalWrittenOff: parseInt(globalStatsRes.rows[0].global_written_off),
                inventoryItems: parseInt(inventoryRes.rows[0].total_items),
                inventoryQty: parseFloat(inventoryRes.rows[0].total_qty)
            };
        }

        res.json({
            user: {
                name: req.user.display_name || req.user.username,
                role: req.user.role,
                username: req.user.username
            },
            myStats: {
                total: parseInt(myStats.total_requests),
                pending: parseInt(myStats.pending_requests),
                approved: parseInt(myStats.approved_requests),
                items: parseFloat(myStats.total_items)
            },
            recent: recentRes.rows,
            managerStats
        });

    } catch (err) {
        console.error('Ошибка загрузки статистики профиля:', err);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

module.exports = router;
