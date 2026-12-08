const express = require('express');
const router = express.Router();
const ExcelJS = require('exceljs');
const bwipjs = require('bwip-js');
const pool = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Генерация наклеек
router.post('/generate', authMiddleware, async (req, res) => {
    try {
        const { codes } = req.body;

        // 1. Получаем данные из базы
        let query = 'SELECT code, name, model FROM inventory';
        let params = [];
        
        if (codes && codes.length > 0) {
            // Если переданы конкретные коды
            query += ' WHERE code = ANY($1)';
            params.push(codes);
        }
        
        // Сортируем по коду для красоты
        query += ' ORDER BY code';
        const result = await pool.query(query, params);
        const items = result.rows;

        if (items.length === 0) {
            return res.status(404).json({ error: 'Нет данных для генерации наклеек' });
        }

        // 2. Создаем Excel-книгу
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Наклейки');

        // 3. Настраиваем ширину колонки А (40)
        worksheet.getColumn(1).width = 40;

        let currentRow = 1;

        // 4. Проходимся по каждой позиции и верстаем наклейку
        for (const item of items) {
            // --- СТРОКА 1: Наименование (высота 26) ---
            const row1 = worksheet.getRow(currentRow);
            row1.height = 26;
            const cell1 = row1.getCell(1);
            // Если есть модель, выводим "Название Модель", иначе просто "Название"
            cell1.value = item.model ? `${item.name} ${item.model}` : item.name;
            cell1.font = { name: 'Calibri', size: 11, bold: true };
            cell1.alignment = { vertical: 'middle', horizontal: 'center' };
            row1.commit();

            // --- СТРОКА 2: Код материала (высота 22) ---
            const row2 = worksheet.getRow(currentRow + 1);
            row2.height = 22;
            const cell2 = row2.getCell(1);
            cell2.value = `Код материала: ${item.code}`;
            cell2.font = { name: 'Calibri', size: 11 };
            cell2.alignment = { vertical: 'middle', horizontal: 'center' };
            row2.commit();

            // --- СТРОКА 3: Штрихкод (высота 61) ---
            const row3 = worksheet.getRow(currentRow + 2);
            row3.height = 61;
            // Выравниваем ячейку, чтобы картинка встала по центру
            row3.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
            row3.commit();

            // Генерируем сам штрихкод (Code128)
            const barcodeBuffer = await bwipjs.toBuffer({
                bcid: 'code128',       // Тип штрихкода
                text: item.code,       // Что кодируем
                scale: 3,              // Масштаб (толщина линий)
                height: 15,            // Высота самого штрихкода (в мм)
                includetext: false,    // Без текста под штрихкодом (текст у нас во 2 строке)
                backgroundcolor: 'FFFFFF'
            });

            // Вставляем картинку в ячейку A3 (row: currentRow + 2)
            const imageId = workbook.addImage({
                buffer: barcodeBuffer,
                extension: 'png',
            });

            worksheet.addImage(imageId, {
                tl: { col: 0, row: currentRow + 2 }, // Top-Left: колонка A, 3-я строка
                ext: { width: 250, height: 50 },     // Размер картинки в пикселях (подогнан под высоту 61pt)
                editAs: 'oneCell'
            });

            // Отступаем 3 строки для следующей наклейки + 1 пустая строка для отреза
            currentRow += 4;
        }

        // 5. Отдаем файл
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
