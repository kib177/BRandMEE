const API = '/api/write-offs';
let currentReportDetails = [];
let reportPage = 1;
const reportPerPage = 25;

async function loadDepartmentsForFilter() {
    try {
        const res = await fetch('/api/directories/departments', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
            const depts = await res.json();
            const select = document.getElementById('filterDepartment');
            if (select) {
                select.innerHTML = '<option value="">🏢 Все отделы</option>' +
                    depts.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
            }
        }
    } catch (e) {
        console.error('Ошибка загрузки отделов для фильтра', e);
    }
}

async function init() {
    if (!token) {
        window.location.href = '/welcome.html';
        return;
    }
    try {
        const res = await fetch('/api/auth/me', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Unauthorized');
        const data = await res.json();
        
        if (!['admin', 'moderator', 'storekeeper'].includes(data.user.role)) {
            window.location.href = '/welcome.html';
            return;
        }
        currentUser = data.user;
        loadRequests({ status: 'pending' });
        loadDepartmentsForFilter(); 
    } catch (e) {
        window.location.href = '/welcome.html';
    }
}

function authHeaders() {
    return { 'Authorization': `Bearer ${token}` };
}

async function loadRequests(params = {}) {
    const url = new URL(API, window.location.origin);
    Object.entries(params).forEach(([k, v]) => {
        if (v) url.searchParams.set(k, v);
    });
    try {
        const res = await fetch(url, { headers: authHeaders() });
        if (!res.ok) {
            if (res.status === 401) {
                localStorage.removeItem('token');
                window.location.href = '/welcome.html';
                return;
            }
            throw new Error('Ошибка загрузки');
        }
        const data = await res.json();
        renderTable(data);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function renderTable(requests) {
    const tbody = document.querySelector('#requestsTable tbody');
    if (!tbody) return;

    if (requests.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; padding: 2rem; color: #888;">Заявок не найдено</td></tr>';
        return;
    }

    const statusMap = {
        'pending': 'Ожидает',
        'approved': 'Подтверждено',
        'rejected': 'Отклонено'
    };

    tbody.innerHTML = requests.map(r => `
        <tr>
            <td><span class="type-badge">${escapeHtml(r.item_code)}</span></td>
            <td>
                <div class="item-name">${escapeHtml(r.item_name)}</div>
                <div class="item-model">${escapeHtml(r.model || '—')}</div>
            </td>
            <td style="text-align: center;">
                <b>${r.quantity}</b> <span style="font-size:0.75rem; color:#666;">${escapeHtml(r.unit)}</span>
            </td>
            <td>${escapeHtml(r.equipment_name || '—')}</td>
            <td>
                <div class="user-info">${escapeHtml(r.requester_display_name || r.requested_by)}</div>
                <div class="date-info">${new Date(r.requested_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}</div>
            </td>
             <td>
                <span class="status-badge ${r.status}">${statusMap[r.status] || r.status}</span>
            </td>
            <td title="${escapeHtml(r.comment || '')}" style="max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.8rem; color: #555;">
                ${escapeHtml(r.comment || '—')}
            </td>
                        <td class="actions-cell">
                <div class="actions-wrapper">
                    ${r.status === 'pending' ? `
                        <button class="btn-icon success js-resolve" data-id="${r.id}" data-status="approved" title="Подтвердить">✅</button>
                        <button class="btn-icon danger js-resolve" data-id="${r.id}" data-status="rejected" title="Отклонить">❌</button>
                    ` : ''}
                    <button class="btn-icon danger js-delete-request" data-id="${r.id}" title="Удалить заявку">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');

    // Перепривязываем обработчики событий (как было в вашем старом коде)
    tbody.removeEventListener('click', onTableClick);
    tbody.addEventListener('click', onTableClick);
    
    document.querySelectorAll('.js-delete-request').forEach(btn => {
        btn.addEventListener('click', () => deleteRequest(btn.dataset.id));
    });
}

function onTableClick(e) {
    const btn = e.target.closest('.js-resolve');
    if (!btn) return;
    resolve(Number(btn.dataset.id), btn.dataset.status);
}

async function resolve(id, status) {
    const msg = status === 'approved' ? 'подтвердить списание' : 'отклонить';
    if (!confirm(`Вы уверены, что хотите ${msg}?`)) return;
    try {
        const res = await fetch(`${API}/${id}`, {
            method: 'PATCH',
            headers: { ...authHeaders(), 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        });
        if (!res.ok) {
            const err = await res.json();
            showToast(err.error || 'Ошибка', 'error');
        } else {
            loadRequests(getCurrentFilters());
            showToast(`Заявка ${status === 'approved' ? 'подтверждена' : 'отклонена'}`, 'success');
        }
    } catch (e) {
        showToast('Ошибка сети', 'error');
    }
}

function getCurrentFilters() {
    const filters = {
        status: document.getElementById('filterStatus').value,
        from: document.getElementById('filterFrom').value,
        to: document.getElementById('filterTo').value,
        equipment: document.getElementById('filterEquip').value
    };

    if (currentUser && currentUser.role !== 'admin') {
        filters.department_id = currentUser.department_id;
    } else {
        const deptSelect = document.getElementById('filterDepartment');
        filters.department_id = deptSelect ? deptSelect.value : '';
    }

    return filters;
}

async function exportExcel() {
    try {
        await loadScript('/js/library/xlsx.full.min.js');
        const filters = getCurrentFilters();
        const allData = await fetchAllForExport(filters);
        const exportData = allData.map(r => ({
            'ID': r.id,
            'Код': r.item_code,
            'Наименование': r.item_name,
            'Количество': r.quantity,
            'Ед.изм.': r.unit,
            'Оборудование': r.equipment_name || '',
            'Запросил': r.requester_display_name || r.requested_by,
            'Дата запроса': new Date(r.requested_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }),
            'Статус': r.status,
            'Дата решения': r.resolved_at ? new Date(r.resolved_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }) : '',
            'Комментарий': r.comment || ''
        }));
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Списания');
        XLSX.writeFile(wb, `spisaniya_${new Date().toISOString().slice(0, 10)}.xlsx`);
        showToast('Excel-отчёт сохранён', 'success');
    } catch (e) {
        showToast('Ошибка экспорта: ' + e.message, 'error');
    }
}

async function exportCSV() {
    try {
        const filters = getCurrentFilters();
        const allData = await fetchAllForExport(filters);
        const headers = ['ID', 'Код', 'Наименование', 'Количество', 'Ед.изм.', 'Оборудование', 'Запросил', 'Дата запроса', 'Статус', 'Дата решения', 'Комментарий'];
        const rows = allData.map(r => [
            r.id, r.item_code, r.item_name, r.quantity, r.unit,
            r.equipment_name || '', r.requester_display_name || r.requested_by,
            new Date(r.requested_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }),
            r.status,
            r.resolved_at ? new Date(r.resolved_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }) : '',
            r.comment || ''
        ]);
        
        // ИСПРАВЛЕНИЕ: Правильное экранирование CSV (кавычки и переносы строк)
        const csv = [headers, ...rows]
            .map(row => row.map(c => {
                let str = String(c);
                if (str.includes(';') || str.includes('"') || str.includes('\n')) {
                    str = '"' + str.replace(/"/g, '""') + '"';
                }
                return str;
            }).join(';'))
            .join('\n');
            
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `spisaniya_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        showToast('CSV-отчёт сохранён', 'success');
    } catch (e) {
        showToast('Ошибка экспорта: ' + e.message, 'error');
    }
}

async function fetchAllForExport(filters) {
    const url = new URL(API, window.location.origin);
    Object.entries(filters).forEach(([k, v]) => {
        if (v) url.searchParams.set(k, v);
    });
    const res = await fetch(url, { headers: authHeaders() });
    if (!res.ok) throw new Error('Ошибка загрузки для экспорта');
    return await res.json();
}

async function loadReport() {
    const year = document.getElementById('reportYear').value;
    const reportArea = document.getElementById('reportArea');
    if (!reportArea) return;
    
    reportArea.innerHTML = '<div style="padding:2rem; text-align:center; color:#888;">⏳ Формирование отчета...</div>';

    try {
        const res = await fetch(`${API}/report?year=${year}`, { headers: authHeaders() });
        if (!res.ok) throw new Error('Ошибка загрузки отчёта');
        const data = await res.json();

        // 1. Сводка по месяцам
        let html = `<h3 class="report-title">${year} год — сводка по месяцам</h3>`;
        html += `<div class="table-wrapper" style="margin-bottom: 2rem;"><table class="modern-table" style="table-layout: fixed;">
                    <thead><tr>
                        <th style="width: 33%;">Месяц</th>
                        <th style="width: 33%; text-align: center;">Списано единиц</th>
                        <th style="width: 33%; text-align: center;">Заявок</th>
                    </tr></thead><tbody>`;
        const months = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
        
        if (data.monthly && data.monthly.length) {
            data.monthly.forEach(m => {
                html += `<tr>
                    <td><b>${months[parseInt(m.month)-1]}</b></td>
                    <td style="text-align: center; color: var(--danger); font-weight: 600;">${m.total_quantity}</td>
                    <td style="text-align: center;">${m.count_requests}</td>
                </tr>`;
            });
        } else {
            html += '<tr><td colspan="3" style="text-align: center; padding: 2rem;">Нет данных за этот год</td></tr>';
        }
        html += '</tbody></table></div>';

        // 2. По оборудованию
        html += `<h3 class="report-title">Расход по оборудованию</h3>`;
        if (data.byEquipment && data.byEquipment.length) {
            html += `<div class="equip-grid">`;
            data.byEquipment.forEach(e => {
                html += `
                    <div class="equip-card">
                        <div class="equip-name">${escapeHtml(e.equipment || 'Без указания')}</div>
                        <div class="equip-stats">
                            <span class="badge badge-danger">${e.total_quantity} ед.</span>
                            <span class="badge badge-light">${e.count_requests} заявок</span>
                        </div>
                    </div>`;
            });
            html += `</div>`;
        } else {
            html += '<p style="color:#888; margin-bottom: 2rem;">Нет данных</p>';
        }

        // 3. Контейнер для детализации
        html += `<h3 class="report-title" style="margin-top: 2rem;">Детализация всех списаний за ${year} год</h3>`;
        html += `<div id="reportDetailsContainer"></div>`;

        reportArea.innerHTML = html;

        currentReportDetails = data.details || [];
        reportPage = 1;
        renderReportDetails();

    } catch (e) {
        console.error(e);
        reportArea.innerHTML = `<div style="color: var(--danger); padding: 1rem;">Ошибка загрузки отчёта</div>`;
        if (typeof showToast === 'function') showToast('Ошибка загрузки отчёта', 'error');
    }
}

function renderReportDetails() {
    const container = document.getElementById('reportDetailsContainer');
    if (!container) return;

    if (currentReportDetails.length === 0) {
        container.innerHTML = `<div class="table-wrapper"><table class="modern-table"><tr><td style="text-align:center; padding:2rem;">Нет записей за этот год.</td></tr></table></div>`;
        return;
    }

    const totalPages = Math.ceil(currentReportDetails.length / reportPerPage);
    if (reportPage > totalPages) reportPage = totalPages;
    if (reportPage < 1) reportPage = 1;

    const startIdx = (reportPage - 1) * reportPerPage;
    const endIdx = startIdx + reportPerPage;
    const pageData = currentReportDetails.slice(startIdx, endIdx);

    const statusMap = { 'pending': 'Ожидает', 'approved': 'Подтверждено', 'rejected': 'Отклонено' };

    let tableHtml = `
        <div class="table-wrapper">
            <table class="modern-table" style="table-layout: fixed; width: 100%;">
                <thead><tr>
                    <th style="width: 5%;">ID</th>
                    <th style="width: 10%;">Дата</th>
                    <th style="width: 10%;">Код</th>
                    <th style="width: 22%;">Наименование</th>
                    <th style="width: 5%; text-align: center;">Кол-во</th>
                    <th style="width: 10%;">Оборудование</th>
                    <th style="width: 10%;">Запросил</th>
                    <th style="width: 10%;">Статус</th>
                    <th style="width: 18%;">Комментарий</th>
                </tr></thead>
                <tbody>
    `;

    pageData.forEach(r => {
        const reqDate = new Date(r.requested_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }).split(',')[0];
        tableHtml += `<tr>
            <td class="text-muted">#${r.id}</td>
            <td style="font-size: 0.8rem;">${reqDate}</td>
            <td><span class="type-badge">${escapeHtml(r.item_code)}</span></td>
            <td>
                <div class="item-name">${escapeHtml(r.item_name)}</div>
                <div class="item-model">${escapeHtml(r.model || '—')}</div>
            </td>
            <td style="text-align: center;"><b>${r.quantity}</b> <br><span style="font-size:0.7rem; color:#666;">${escapeHtml(r.unit)}</span></td>
            <td style="font-size: 0.8rem;">${escapeHtml(r.equipment_name || '—')}</td>
            <td>
                <div class="user-info">${escapeHtml(r.requester_display_name || r.requested_by)}</div>
            </td>
            <td>
                <span class="status-badge ${r.status}">${statusMap[r.status] || r.status}</span>
            </td>
            <td style="font-size: 0.75rem; color: #555; white-space: normal; word-wrap: break-word;">
                ${escapeHtml(r.comment || '—')}
            </td>
        </tr>`;
    });

    tableHtml += `</tbody></table></div>`;

    let paginationHtml = `
        <div class="pagination-bar" style="margin-top: 1rem; margin-bottom: 0;">
            <button class="btn btn-outline btn-sm" id="btnReportPrev" ${reportPage <= 1 ? 'disabled' : ''}>◀ Назад</button>
            <span id="reportPageInfo" style="font-weight:600; font-size:0.9rem; color:var(--text-secondary);">Стр. ${reportPage} из ${totalPages}</span>
            <button class="btn btn-outline btn-sm" id="btnReportNext" ${reportPage >= totalPages ? 'disabled' : ''}>Вперед ▶</button>
        </div>
    `;

    container.innerHTML = tableHtml + paginationHtml;

    document.getElementById('btnReportPrev')?.addEventListener('click', () => {
        if (reportPage > 1) {
            reportPage--;
            renderReportDetails();
            document.getElementById('reportDetailsContainer').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });

    document.getElementById('btnReportNext')?.addEventListener('click', () => {
        if (reportPage < totalPages) {
            reportPage++;
            renderReportDetails();
            document.getElementById('reportDetailsContainer').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });
}

function bindUIEvents() {
    document.getElementById('applyFilter')?.addEventListener('click', () => loadRequests(getCurrentFilters()));
    document.getElementById('filterStatus')?.addEventListener('change', () => loadRequests(getCurrentFilters()));
    document.getElementById('filterDepartment')?.addEventListener('change', () => loadRequests(getCurrentFilters()));
    document.getElementById('exportExcel')?.addEventListener('click', exportExcel);
    document.getElementById('exportCSV')?.addEventListener('click', exportCSV);
    document.getElementById('loadReport')?.addEventListener('click', loadReport);
}

async function deleteRequest(id) {
  if (!confirm('Удалить заявку безвозвратно?')) return;
  try {
    const res = await fetch(`${API}/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) {
      const err = await res.json();
      showToast(err.error || 'Ошибка удаления', 'error');
    } else {
      loadRequests(getCurrentFilters());
      showToast('Заявка удалена', 'success');
    }
  } catch (e) {
    showToast('Ошибка сети', 'error');
  }
}

init();
bindUIEvents();
