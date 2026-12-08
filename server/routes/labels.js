const express = require('express');
const router = express.Router();
const ExcelJS = require('exceljs');
const bwipjs = require('bwip-js');
const pool = require('../db');
const { authMiddleware } = require('../middleware/auth');

// ==========================================
// 1. ПОЛУЧЕНИЕ СПИСКА ПОЗИЦИЙ ДЛЯ НАКЛЕЕК
// ==========================================
router.get('/items', authMiddleware, async (req, res) => {
    try {
        // Получаем все позиции со склада
        const result = await pool.query('SELECT code, name, model FROM inventory ORDER BY name');
        res.json(result.rows);
    } catch (err) {
        console.error('Ошибка при получении позиций для наклеек:', err);
        res.status(500).json({ error: 'Ошибка загрузки позиций' });
    }
});

// ==========================================
// 2. ГЕНЕРАЦИЯ EXCEL С НАКЛЕЙКАМИ (ВЕРСТКА)
// ==========================================
router.post('/generate', authMiddleware, async (req, res) => {
    try {
        const { codes } = req.body;

        let query = 'SELECT code, name, model FROM inventory';
        let params = [];
        
        // Если переданы конкретные коды (пользователь выбрал галочками)
        if (codes && codes.length > 0) {
            query += ' WHERE code = ANY($1)';
            params.push(codes);
        }
        
        query += ' ORDER BY code';
        const result = await pool.query(query, params);
        const items = result.rows;

        if (items.length === 0) {
            return res.status(404).json({ error: 'Нет данных для генерации наклеек' });
        }

        // Создаем Excel-книгу
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Наклейки');

        // Ширина колонки А = 40
        worksheet.getColumn(1).width = 40;

        let currentRow = 1;

               for (const item of items) {
            // --- СТРОКА 1: Наименование (высота 26) ---
            const row1 = worksheet.getRow(currentRow);
            row1.height = 26;
            const cell1 = row1.getCell(1);
            cell1.value = item.model ? `${item.name} ${item.model}` : item.name;
            cell1.font = { name: 'Calibri', size: 11, bold: true };
            // ДОБАВЛЕНО wrapText: true (перенос строки)
            cell1.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            row1.commit();

            // --- СТРОКА 2: Код материала (высота 22) ---
            const row2 = worksheet.getRow(currentRow + 1);
            row2.height = 22;
            const cell2 = row2.getCell(1);
            cell2.value = `Код материала: ${item.code}`;
            cell2.font = { name: 'Calibri', size: 11 };
            // ДОБАВЛЕНО wrapText: true
            cell2.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            row2.commit();

            // --- СТРОКА 3: Штрихкод (высота 61) ---
            const row3 = worksheet.getRow(currentRow + 2);
            row3.height = 61;
            row3.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
            row3.commit();

            // Генерируем сам штрихкод
            const barcodeBuffer = await bwipjs.toBuffer({
                bcid: 'code128',
                text: item.code,
                scale: 2,              // УМЕНЬШЕНО с 3 до 2 (делает штрихкод уже)
                height: 12,            // УМЕНЬШЕНО с 15 до 12 (пропорционально)
                includetext: false,
                backgroundcolor: 'FFFFFF'
            });

            const imageId = workbook.addImage({
                buffer: barcodeBuffer,
                extension: 'png',
            });

            // Вставляем картинку
            worksheet.addImage(imageId, {
                tl: { col: 0, row: currentRow + 2 },
                ext: { width: 150, height: 40 }, // УМЕНЬШЕНО: ширина со 250 до 150, высота с 50 до 40
                editAs: 'oneCell'
            });

            // Отступаем 3 строки для следующей наклейки + 1 пустая строка
            currentRow += 4;
        }

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="labels.xlsx"');

        await workbook.xlsx.write(res);
        res.end();

    } catch (err) {
        console.error('Ошибка генерации наклеек:', err);
        res.status(500).json({ error: 'Ошибка генерации наклеек' });
    }
});

module.exports = router;
