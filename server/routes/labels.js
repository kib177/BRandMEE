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

        // Жестко задаем ширину колонки А (40 единиц)
        worksheet.getColumn(1).width = 40;

        let currentRow = 1;

        for (const item of items) {
            // --- СТРОКА 1: Наименование ---
            const row1 = worksheet.getRow(currentRow);
            row1.height = 40; // Ваша высота
            const cell1 = row1.getCell(1);
            cell1.value = item.model ? `${item.name} ${item.model}` : item.name;
            cell1.font = { name: 'Calibri', size: 12, bold: true };
            cell1.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            row1.commit();

            // --- СТРОКА 2: Код материала ---
            const row2 = worksheet.getRow(currentRow + 1);
            row2.height = 30; // Ваша высота
            const cell2 = row2.getCell(1);
            cell2.value = `Код материала: ${item.code}`;
            cell2.font = { name: 'Calibri', size: 11 };
            cell2.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            row2.commit();

            // --- СТРОКА 3: Штрихкод ---
            const row3 = worksheet.getRow(currentRow + 2);
            row3.height = 60; // Ваша высота
            row3.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
            row3.commit();

            // Генерируем картинку со штрихкодом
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

            // --- ЦЕНТРИРОВАНИЕ КАРТИНКИ ---
            // Примерная ширина колонки А (40 единиц) в пикселях ≈ 300px
            // Примерная высота строки 3 (60 пт) в пикселях ≈ 80px
            const colWidthPx = 300;
            const imgWidth = 160; // Ширина штрихкода
            const rowHeightPx = 80;
            const imgHeight = 60; // Высота штрихкода

            // Вычисляем отступы от левого верхнего угла ячейки
            const offsetX = (colWidthPx - imgWidth) / 2;
            const offsetY = (rowHeightPx - imgHeight) / 2;

            worksheet.addImage(imageId, {
                tl: { 
                    col: 0, 
                    row: currentRow + 2,
                    // 9525 EMU = 1 пиксель (внутренняя система измерений Excel)
                    nativeColOff: offsetX * 9525, 
                    nativeRowOff: offsetY * 9525
                },
                ext: { width: imgWidth, height: imgHeight }, 
                editAs: 'oneCell'
            });

            // Отступ для следующей наклейки (3 строки наклейки + 1 пустая строка)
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
