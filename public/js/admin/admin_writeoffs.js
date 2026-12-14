const API = '/api/write-offs';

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
    try {
        const res = await fetch(`${API}/report?year=${year}`, { headers: authHeaders() });
        if (!res.ok) throw new Error('Ошибка загрузки отчёта');
        const data = await res.json();

        let html = `<h3>${year} год — сводка</h3>`;
        html += '<div style="overflow-x: auto;"><table><tr><th>Месяц</th><th>Списано единиц</th><th>Заявок</th></tr>';
        const months = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
        if (data.monthly && data.monthly.length) {
            data.monthly.forEach(m => {
                html += `<tr><td>${months[parseInt(m.month)-1]}</td><td>${m.total_quantity}</td><td>${m.count_requests}</td></tr>`;
            });
        } else {
            html += '<tr><td colspan="3">Нет данных</td></tr>';
        }
        html += '</table></div>';

        html += '<h4>По оборудованию</h4><ul>';
        if (data.byEquipment && data.byEquipment.length) {
            data.byEquipment.forEach(e => {
                html += `<li>${escapeHtml(e.equipment || 'Без указания')}: ${e.total_quantity} ед. (${e.count_requests} заявок)</li>`;
            });
        } else {
            html += '<li>Нет данных</li>';
        }
        html += '</ul>';

        html += `<h3>Детализация всех списаний за ${year} год</h3>`;
        html += '<div style="overflow-x: auto;"><table><thead><tr>';
        html += '<th>ID</th><th>Дата/время запроса</th><th>Код</th><th>Наименование</th>';
        html += '<th>Артикул</th><th>Кол-во</th><th>Ед.</th><th>Оборудование</th><th>Запросил</th>';
        html += '<th>Статус</th><th>Дата решения</th><th>Комментарий</th>';
        html += '</tr></thead><tbody>';
        if (data.details && data.details.length) {
            data.details.forEach(r => {
                const reqDate = new Date(r.requested_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
                const resDate = r.resolved_at ? new Date(r.resolved_at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }) : '—';
                html += `<tr>
                    <td>${r.id}</td>
                    <td>${reqDate}</td>
                    <td>${escapeHtml(r.item_code)}</td>
                    <td>${escapeHtml(r.item_name)}</td>
                    <td>${escapeHtml(r.model || '—')}</td>
                    <td>${r.quantity}</td>
                    <td>${escapeHtml(r.unit)}</td>
                    <td>${escapeHtml(r.equipment_name || '—')}</td>
                    <td>${escapeHtml(r.requester_display_name || r.requested_by)}</td>
                    <td style="color:${r.status==='approved'?'green':r.status==='rejected'?'red':'orange'}">${r.status}</td>
                    <td>${resDate}</td>
                    <td>${escapeHtml(r.comment || '—')}</td>
                </tr>`;
            });
            html += '</tbody></table></div>';
        } else {
            html += '</tbody></table></div><p>Нет записей за этот год.</p>';
        }

        document.getElementById('reportArea').innerHTML = html;
    } catch (e) {
        showToast('Ошибка загрузки отчёта', 'error');
    }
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
