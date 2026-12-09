(function () {
    'use strict';

    const token = localStorage.getItem('token');
    if (!token) { window.location.href = '/welcome.html'; return; }

    let charts = {};

    // Установка дат по умолчанию
    const today = new Date();
    document.getElementById('dateTo').value = today.toISOString().split('T')[0];
    const sixMonthsAgo = new Date(today.getFullYear(), today.getMonth() - 6, 1);
    document.getElementById('dateFrom').value = sixMonthsAgo.toISOString().split('T')[0];

    // Загрузка справочников (Отделы и Оборудование)
    async function loadFilters() {
        try {
            const [deptRes, equipRes] = await Promise.all([
                fetch('/api/directories/departments', { headers: { 'Authorization': `Bearer ${token}` } }),
                fetch('/api/directories/equipment', { headers: { 'Authorization': `Bearer ${token}` } })
            ]);
            
            if (deptRes.ok) {
                const depts = await deptRes.json();
                document.getElementById('filterDepartment').innerHTML = '<option value="">Все отделы</option>' +
                    depts.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
            }
            
            if (equipRes.ok) {
                const equips = await equipRes.json();
                document.getElementById('filterEquipment').innerHTML = '<option value="">Все оборудование</option>' +
                    equips.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
            }
        } catch (e) { console.error('Ошибка загрузки фильтров', e); }
    }

    // Загрузка отчета
    async function loadReport() {
        const from = document.getElementById('dateFrom').value;
        const to = document.getElementById('dateTo').value;
        const department_id = document.getElementById('filterDepartment').value;
        const equipment_id = document.getElementById('filterEquipment').value;
        const status = document.getElementById('filterStatus').value;

        if (!from || !to) return alert('Выберите период');

        const params = new URLSearchParams({ from, to });
        if (department_id) params.append('department_id', department_id);
        if (equipment_id) params.append('equipment_id', equipment_id);
        if (status) params.append('status', status);

        try {
            const res = await fetch(`/api/reports/writeoffs-extended?${params}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) throw new Error('Ошибка сервера');
            const data = await res.json();

            // 1. Метрики
            document.getElementById('metricTotalCount').textContent = data.metrics.total_count || 0;
            document.getElementById('metricTotalQty').textContent = data.metrics.total_qty || 0;
            document.getElementById('metricAvg').textContent = Number(data.metrics.avg_per_day || 0).toFixed(2);

            // 2. График по дням
            renderChartDaily(data.byDay);

            // 3. Таблица "Расход по оборудованию"
            renderEquipDetails(data.byEquipmentDetails);

            // 4. Детализация (сырой список)
            renderDetails(data.details);

        } catch (err) {
            alert(err.message);
        }
    }

    function renderChartDaily(byDay) {
        const ctx = document.getElementById('chartDaily').getContext('2d');
        if (charts.daily) charts.daily.destroy();
        
        charts.daily = new Chart(ctx, {
            type: 'line',
            data: {
                labels: byDay.map(d => new Date(d.day).toLocaleDateString('ru')),
                datasets: [{
                    label: 'Списано (ед.)',
                    data: byDay.map(d => d.total_qty),
                    borderColor: '#2e86c1',
                    backgroundColor: 'rgba(46,134,193,0.1)',
                    fill: true,
                    tension: 0.3
                }]
            },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }

    function renderEquipDetails(rows) {
        const tbody = document.querySelector('#equipDetailsTable tbody');
        if (!rows || !rows.length) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">Нет данных о списаниях на оборудование</td></tr>';
            return;
        }

        // Группируем визуально по оборудованию для красоты
        let currentEquip = '';
        let html = '';

        rows.forEach(r => {
            const isNewEquip = r.equipment_name !== currentEquip;
            currentEquip = r.equipment_name;

            html += `
                <tr style="${isNewEquip ? 'background: #f0f4f8; font-weight: bold;' : ''}">
                    <td>${isNewEquip ? escapeHtml(r.equipment_name || 'Без оборудования') : ''}</td>
                    <td>${escapeHtml(r.item_code)}</td>
                    <td>${escapeHtml(r.item_name)}</td>
                    <td style="color: #c0392b; font-weight: bold;">${r.total_qty} ${escapeHtml(r.unit)}</td>
                </tr>
            `;
        });
        tbody.innerHTML = html;
    }

    function renderDetails(rows) {
        const tbody = document.querySelector('#detailsTable tbody');
        if (!rows || !rows.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">Нет данных</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map(r => `
            <tr>
                <td>${new Date(r.requested_at).toLocaleDateString('ru')}</td>
                <td>${escapeHtml(r.item_code)}</td>
                <td>${escapeHtml(r.item_name)}</td>
                <td><b>${r.quantity}</b> ${escapeHtml(r.unit)}</td>
                <td>${escapeHtml(r.equipment_name || '—')}</td>
                <td>${escapeHtml(r.department_name || '—')}</td>
                <td>${r.status === 'approved' ? '<span style="color:green">Списано</span>' : r.status}</td>
            </tr>
        `).join('');
    }

    // Обработчики
    document.getElementById('btnLoad').addEventListener('click', loadReport);
    
    // Автозагрузка при старте
    loadFilters().then(loadReport);
})();
