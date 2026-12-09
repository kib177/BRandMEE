(function () {
    'use strict';

    const token = localStorage.getItem('token');
    if (!token) { window.location.href = '/welcome.html'; return; }

    let charts = {};
    let reportData = null;

    // 1. Инициализация дат (по умолчанию: этот месяц)
    const today = new Date();
    document.getElementById('dateTo').value = today.toISOString().split('T')[0];
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    document.getElementById('dateFrom').value = firstDay.toISOString().split('T')[0];

    // 2. Загрузка справочников
   async function loadFilters() {
        // Ждем загрузки currentUser (так как auth.js может грузиться параллельно)
        if (typeof currentUser === 'undefined' || currentUser === null) {
            setTimeout(loadFilters, 100);
            return;
        }

        const deptSelect = document.getElementById('filterDepartment');
        const deptGroup = deptSelect?.closest('.filter-group');

        // Если это НЕ админ — прячем селект и показываем название его отдела
        if (currentUser.role !== 'admin' && deptGroup) {
            // Получаем название отдела (если оно не пришло в токене, подгружаем справочник)
            let deptName = currentUser.department_name || 'Ваш отдел';
            
            deptGroup.innerHTML = `
                <label>Отдел</label>
                <div style="padding: 0.55rem 0.5rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: #f8fafc; color: #555; font-weight: 600;">
                    ${deptName}
                </div>
            `;
        }

        try {
            const [deptRes, equipRes] = await Promise.all([
                fetch('/api/directories/departments', { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch('/api/directories/equipment', { headers: { 'Authorization': `Bearer ${token}` } })
            ]);
            
            // Заполняем селект отделов (он останется видимым только для админа)
            if (deptRes.ok && deptSelect) {
                const depts = await deptRes.json();
                deptSelect.innerHTML = '<option value="">Все отделы</option>' +
                    depts.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
                
                // Если это не админ, принудительно ставим его отдел в значение
                if (currentUser.role !== 'admin') {
                    deptSelect.value = currentUser.department_id;
                }
            }
            
            // Заполняем селект оборудования
            if (equipRes.ok) {
                const equips = await equipRes.json();
                document.getElementById('filterEquipment').innerHTML = '<option value="">Всё оборудование</option>' +
                    equips.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
            }
        } catch (e) { console.error('Ошибка загрузки фильтров', e); }
    }

    // 3. Загрузка отчета
    async function loadReport() {
        const from = document.getElementById('dateFrom').value;
        const to = document.getElementById('dateTo').value;
        const dept = document.getElementById('filterDepartment').value;
        const equip = document.getElementById('filterEquipment').value;

        if (!from || !to) return alert('Выберите период');

        const params = new URLSearchParams({ from, to });
        if (dept) params.append('department_id', dept);
        if (equip) params.append('equipment_id', equip);

        const btn = document.getElementById('btnLoad');
        btn.textContent = 'Загрузка...';
        btn.disabled = true;

        try {
            const res = await fetch(`/api/reports/new-writeoff-report?${params}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) throw new Error('Ошибка загрузки');
            reportData = await res.json();

            renderMetrics(reportData.metrics);
            renderCharts(reportData);
            renderEquipDetails(reportData.detailsEquip);

        } catch (err) {
            alert(err.message);
        } finally {
            btn.textContent = 'Сформировать';
            btn.disabled = false;
        }
    }

    // 4. Отрисовка метрик
    function renderMetrics(m) {
        document.getElementById('metricReqCount').textContent = m.total_requests || 0;
        document.getElementById('metricTotalQty').textContent = m.total_qty || 0;
        document.getElementById('metricAvg').textContent = Number(m.avg_per_request || 0).toFixed(2);
    }

    // 5. Отрисовка графиков
    function renderCharts(data) {
        if (typeof Chart === 'undefined') return;
        Object.values(charts).forEach(c => c && c.destroy());
        charts = {};

        // График по дням
        const ctxDaily = document.getElementById('chartDaily').getContext('2d');
        charts.daily = new Chart(ctxDaily, {
            type: 'line',
            data: {
                labels: data.byDay.map(d => new Date(d.day).toLocaleDateString('ru')),
                datasets: [{
                    label: 'Списано (шт/м)',
                    data: data.byDay.map(d => d.total_qty),
                    borderColor: '#2e86c1',
                    backgroundColor: 'rgba(46,134,193,0.2)',
                    fill: true,
                    tension: 0.3
                }]
            },
            options: { responsive: true, maintainAspectRatio: false }
        });

        // График по оборудованию
        const ctxEquip = document.getElementById('chartEquip').getContext('2d');
        charts.equip = new Chart(ctxEquip, {
            type: 'bar',
            data: {
                labels: data.byEquip.map(e => e.equipment_name || 'Без оборудования'),
                datasets: [{
                    label: 'Расход',
                    data: data.byEquip.map(e => e.total_qty),
                    backgroundColor: '#e67e22'
                }]
            },
            options: { responsive: true, maintainAspectRatio: false, indexAxis: 'y' }
        });

        // График ТОП запчастей
        const ctxTop = document.getElementById('chartTopItems').getContext('2d');
        charts.top = new Chart(ctxTop, {
            type: 'doughnut',
            data: {
                labels: data.topItems.map(i => i.item_name),
                datasets: [{
                    data: data.topItems.map(i => i.total_qty),
                    backgroundColor: ['#2ecc71', '#3498db', '#9b59b6', '#f1c40f', '#e74c3c']
                }]
            },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }

    // 6. Отрисовка таблицы "Запчасти по оборудованию"
    function renderEquipDetails(rows) {
        const tbody = document.querySelector('#tableEquipDetails tbody');
        if (!rows || rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:2rem;">Нет данных за выбранный период</td></tr>';
            return;
        }

        let html = '';
        let currentEquip = null;
        let equipTotal = 0;
        let equipRows = [];

        // Группируем строки по оборудованию, чтобы визуально выделить блоки
        rows.forEach(r => {
            if (currentEquip !== null && r.equipment_name !== currentEquip) {
                // Закрываем предыдущий блок
                html += renderEquipBlock(currentEquip, equipRows, equipTotal);
                equipRows = [];
                equipTotal = 0;
            }
            currentEquip = r.equipment_name;
            equipRows.push(r);
            equipTotal += Number(r.total_qty);
        });
        // Добавляем последний блок
        if (currentEquip !== null) {
            html += renderEquipBlock(currentEquip, equipRows, equipTotal);
        }

        tbody.innerHTML = html;
    }

    function renderEquipBlock(equipName, parts, total) {
        let html = '';
        parts.forEach((p, index) => {
            html += `
                <tr>
                    ${index === 0 ? `<td rowspan="${parts.length}" style="font-weight:bold; background:#f8fafc; border-right:2px solid #dde4ed;">${escapeHtml(equipName || 'Без оборудования')}</td>` : ''}
                    <td>${escapeHtml(p.item_code)}</td>
                    <td>${escapeHtml(p.item_name)}</td>
                    <td style="text-align:right; font-weight:bold; color:#c0392b;">${p.total_qty} ${escapeHtml(p.unit)}</td>
                </tr>
            `;
        });
        // Итоговая строка по оборудованию
        html += `
            <tr style="background:#eaf4fb; font-weight:bold;">
                <td colspan="3" style="text-align:right;">Итого по оборудованию:</td>
                <td style="text-align:right; color:#1a56a4;">${total}</td>
            </tr>
            <tr><td colspan="4" style="border:none; height:10px;"></td></tr>
        `;
        return html;
    }

    // 7. Экспорт в Excel (Упрощенный)
    document.getElementById('btnExport').addEventListener('click', () => {
        if (!reportData || !reportData.detailsEquip.length) return alert('Нет данных для экспорта');
        
        // Формируем плоский массив для Excel
        const exportData = reportData.detailsEquip.map(r => ({
            'Оборудование': r.equipment_name || 'Без оборудования',
            'Код запчасти': r.item_code,
            'Наименование': r.item_name,
            'Количество': r.total_qty,
            'Ед.': r.unit
        }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Расход по оборудованию');
        XLSX.writeFile(wb, `report_${new Date().toISOString().slice(0,10)}.xlsx`);
    });

    // Запуск
    document.getElementById('btnLoad').addEventListener('click', loadReport);
    loadFilters().then(loadReport);

})();
