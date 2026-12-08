const express = require('express');
const router = express.Router();
const ExcelJS = require('exceljs');
const bwipjs = require('bwip-js');
const pool = require('../db');
const { authMiddleware } = require('../middleware/auth');

// 1. Получение списка позиций
router.get('/items', authMiddleware, async (req, res) => {
    try {
        const result = await pool.query('SELECT code, name, model FROM inventory ORDER BY name');
        res.json(result.rows);
    } catch (err) {
        console.error('Ошибка при получении позиций:', err);
        res.status(500).json({ error: 'Ошибка загрузки позиций' });
    }
});

// 2. Генерация наклеек
router.post('/generate', authMiddleware, async (req, res) => {
    try {
        const { codes } = req.body;
        let query = 'SELECT code, name, model FROM inventory';
        let params = [];
        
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

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Наклейки');

        // Ширина колонки А = 40
        worksheet.getColumn(1).width = 40;

        let currentRow = 1;

        for (const item of items) {
            // --- СТРОКА 1: Наименование ---
            const row1 = worksheet.getRow(currentRow);
            row1.height = 50; // Высота 50, чтобы длинный текст переносился
            const cell1 = row1.getCell(1);
            cell1.value = item.model ? `${item.name} ${item.model}` : item.name;
            cell1.font = { name: 'Calibri', size: 11, bold: true };
            // Включаем перенос текста (wrapText)
            cell1.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            row1.commit();

            // --- СТРОКА 2: Код материала ---
            const row2 = worksheet.getRow(currentRow + 1);
            row2.height = 30; 
            const cell2 = row2.getCell(1);
            cell2.value = `Код материала: ${item.code}`;
            cell2.font = { name: 'Calibri', size: 11 };
            // Включаем перенос текста (wrapText)
            cell2.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            row2.commit();

            // --- СТРОКА 3: Штрихкод ---
            const row3 = worksheet.getRow(currentRow + 2);
            row3.height = 60; 
            row3.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
            row3.commit();

            // Генерируем картинку
            const barcodeBuffer = await bwipjs.toBuffer({
                bcid: 'code128',
                text: item.code,
                scale: 2,
                height: 10,
                includetext: false,
                backgroundcolor: 'FFFFFF',
                paddingwidth: 0,
                paddingheight: 0
            });

            const imageId = workbook.addImage({
                buffer: barcodeBuffer,
                extension: 'png',
            });

            // --- ТОЧНОЕ ЦЕНТРИРОВАНИЕ ---
            // 1 пиксель = 9525 EMU (внутренние единицы Excel)
            // Ширина колонки А (40) ≈ 285 пикселей.
            // Ширина штрихкода = 160 пикселей. 
            // Отступ слева = (285 - 160) / 2 = 62.5 пикселя. (62.5 * 9525 = 595312)
            // Высота строки 3 = 60pt (80 пикселей).
            // Высота штрихкода = 40 пикселей.
            // Отступ сверху = (80 - 40) / 2 = 20 пикселей. (20 * 9525 = 190500)

            worksheet.addImage(imageId, {
                tl: { 
                    col: 0, 
                    row: currentRow + 1, // ИСПРАВЛЕНИЕ: Индексация с 0, поэтому 3-я строка это +1
                    nativeColOff: 595312, // ИСПРАВЛЕНИЕ: Точный сдвиг вправо для центра
                    nativeRowOff: 190500  // Точный сдвиг вниз для центра
                },
                ext: { width: 160, height: 40 }, // Размер картинки
                editAs: 'oneCell'
            });

            // Отступ для следующей наклейки (3 строки + 1 пустая)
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
