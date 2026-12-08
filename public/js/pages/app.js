// app.js – основная логика главной страницы
let inventory = [];

async function loadData() {
    try {
        inventory = await fetchInventory();
    } catch {
        inventory = [];
        showToast('Сервер недоступен', 'error');
    }
    applyFilterAndRender();
}

function applyFilterAndRender() {
    applyFilters(inventory);
    if (selectedRowCode && !filteredInventory.some(item => item.code === selectedRowCode)) {
        selectedRowCode = null;
    }
    renderTable(filteredInventory);
    updateStats(inventory);
}

function executeAction(action, data) {
    switch (action) {
        case 'add': openAddModal(); break;
        case 'edit': openEditModal(data); break;
        case 'delete': openConfirmDelete(data); break;
        case 'import': document.getElementById('importFileInput').click(); break;
    }
}

function requireAuth(action, data) {
    if (!currentUser) {
        showLoginModal(() => executeAction(action, data));
        return;
    }
    if (action !== 'writeoff' && currentUser.role !== 'admin' && currentUser.role !== 'moderator' && currentUser.role !== 'storekeeper') {
        showToast('Недостаточно прав', 'error');
        return;
    }
    executeAction(action, data);
}

function bindEvents() {
    // Поиск
    const searchInput = document.getElementById('searchInput');
searchInput.oninput = debounce(() => {
    searchQuery = searchInput.value;
    applyFilterAndRender();
}, 250); // задержка 250 мс

    // Фильтры
    document.getElementById('filterType').onchange = () => {
        filterTypeValue = document.getElementById('filterType').value;
        applyFilterAndRender();
    };
   document.getElementById('btnItemStats').onclick = () => {
        const checked = document.querySelector('.row-selector:checked');
        if (checked) {
            showItemStats(checked.dataset.code);
        } else {
            showToast('Выберите одну позицию для просмотра статистики', 'error');
        }
    };
    document.getElementById('filterEquipment').onchange = () => {
        filterEquipmentValue = document.getElementById('filterEquipment').value;
        applyFilterAndRender();
    };

    // Фильтр по отделу (только для админа)
    const filterDeptEl = document.getElementById('filterDepartment');
    if (filterDeptEl) {
        filterDeptEl.addEventListener('change', () => {
            filterDepartmentValue = filterDeptEl.value;
            applyFilterAndRender();
        });
    }

    // Сброс фильтров
    document.getElementById('btnResetFilters').onclick = () => {
        document.getElementById('searchInput').value = '';
        searchQuery = '';
        filterTypeValue = '';
        filterEquipmentValue = '';
        filterDepartmentValue = '';
        document.getElementById('filterType').value = '';
        document.getElementById('filterEquipment').value = '';
        const filterDept = document.getElementById('filterDepartment');
        if (filterDept) filterDept.value = '';
        selectedRowCode = null;
        applyFilterAndRender();
    };

    // Сортировка
    document.querySelectorAll('thead th[data-sort]').forEach(th => th.onclick = () => {
        const key = th.dataset.sort;
        if (sortConfig.key === key) sortConfig.direction = sortConfig.direction === 'asc' ? 'desc' : 'asc';
        else { sortConfig.key = key; sortConfig.direction = 'asc'; }
        applyFilterAndRender();
    });

    // Экспорт
    document.getElementById('btnExportExcel').onclick = () => exportExcel(filteredInventory);
    document.getElementById('btnExportCSV').onclick = () => exportCSV(filteredInventory);

    // CRUD
    document.getElementById('btnAdd').onclick = () => requireAuth('add');
    document.getElementById('btnImport').onclick = () => requireAuth('import');
    document.getElementById('btnEdit').onclick = () => {
        const checked = document.querySelector('.row-selector:checked');
        if (checked) {
            requireAuth('edit', checked.dataset.code);
        }
    };
     document.getElementById('btnDeleteSelected').onclick = () => {
        const checked = document.querySelector('.row-selector:checked');
        if (checked) {
            requireAuth('delete', checked.dataset.code);
        }
    };
     document.getElementById('btnWriteOff').onclick = () => {
        const checkedBoxes = Array.from(document.querySelectorAll('.row-selector:checked'));
        if (checkedBoxes.length === 0) return;
        
        openBulkWriteOffModal(checkedBoxes.map(cb => cb.dataset.code));
    };

    // Импорт с выбором отдела
    document.getElementById('importFileInput').onchange = async (e) => {
        if (!currentUser || (currentUser.role !== 'moderator' && currentUser.role !== 'admin' && currentUser.role !== 'storekeeper')) {
            showToast('Требуется авторизация', 'error');
            e.target.value = '';
            return;
        }
        if (e.target.files[0]) {
            const file = e.target.files[0];
            const ext = file.name.split('.').pop().toLowerCase();

            // Получаем выбранный отдел (только для админа)
            let departmentId = null;
            if (currentUser.role === 'admin') {
                const deptSelect = document.getElementById('importDepartment');
                departmentId = deptSelect ? deptSelect.value : '';
            }

            try {
                if (ext === 'xlsx' || ext === 'xls') {
                    await loadScript('/js/library/xlsx.full.min.js');
                }

                const formData = new FormData();
                formData.append('file', file);
                if (departmentId) {
                    formData.append('department_id', departmentId);
                }

                const res = await fetch('/api/inventory/import-' + (ext === 'csv' ? 'csv' : 'excel'), {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` },
                    body: formData
                });

                if (!res.ok) {
                    const err = await res.json();
                    throw new Error(err.error || 'Ошибка импорта');
                }

                const result = await res.json();
                showToast(`✅ Импортировано: ${result.count}`, 'success');
                if (result.skippedCount) {
                    showToast(`Пропущено: ${result.skippedCount}`, 'warning');
                }

                // Очищаем фильтры и перезагружаем
                searchQuery = '';
                filterTypeValue = '';
                filterEquipmentValue = '';
                document.getElementById('searchInput').value = '';
                document.getElementById('filterType').value = '';
                document.getElementById('filterEquipment').value = '';
                selectedRowCode = null;
                await loadData();
                await loadDirectoriesForForm();
            } catch (err) {
                showToast(err.message, 'error');
            }
            e.target.value = '';
        }
    };

    document.getElementById('btnCloseItemStats')?.addEventListener('click', () => {
    document.getElementById('itemStatsOverlay').classList.add('hidden');
});
    document.getElementById('btnSubmit').onclick = submitForm;
    document.getElementById('btnCancel').onclick = () => document.getElementById('modalOverlay').classList.add('hidden');
    document.getElementById('btnCloseView').onclick = () => document.getElementById('viewModalOverlay').classList.add('hidden');
    document.getElementById('btnConfirmDelete').onclick = executeDelete;
    document.getElementById('btnConfirmCancel').onclick = () => document.getElementById('confirmOverlay').classList.add('hidden');
    
    // Закрытие модалок и сканера по Escape
        document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            document.getElementById('itemStatsOverlay')?.classList.add('hidden');
            document.getElementById('modalOverlay').classList.add('hidden');
            document.getElementById('viewModalOverlay').classList.add('hidden');
            document.getElementById('confirmOverlay').classList.add('hidden');
            if (typeof stopScanner === 'function') stopScanner();
        }
    });
}

function updateDate() {
    document.getElementById('currentDate').textContent = new Date().toLocaleDateString('ru-RU', {
        weekday:'short', day:'2-digit', month:'long', year:'numeric'
    });
}

// ========== ЛОГИКА МАССОВОГО СПИСАНИЯ ==========

async function openBulkWriteOffModal(codes) {
    const overlay = document.getElementById('bulkWriteOffOverlay');
    const tbody = document.getElementById('bulkWriteOffItemsBody');
    const equipSelect = document.getElementById('bulkWriteOffEquipment');
    
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;">Загрузка...</td></tr>';
    overlay.classList.remove('hidden');

    // 1. Загружаем оборудование
    if (equipSelect.options.length <= 1) {
        try {
            const res = await fetch('/api/directories/equipment', {
                headers: { 'Authorization': `Bearer ${getToken()}` }
            });
            if (res.ok) {
                const equips = await res.json();
                equipSelect.innerHTML = '<option value="">— Выберите оборудование —</option>' + 
                    equips.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
            }
        } catch (e) { console.error(e); }
    }

    // 2. Формируем список выбранных позиций
    let html = '';
    for (const code of codes) {
        const item = inventory.find(i => i.code === code);
        if (!item) continue;

        // Если на складе 0 или меньше, блокируем ввод
        const isOutOfStock = item.quantity <= 0;
        
               html += `
            <tr>
                <td>
                    <b style="font-size: 0.8rem;">${escapeHtml(item.code)}</b><br>
                    <span style="font-size:0.7rem; color:#555;">${escapeHtml(item.name)}</span>
                </td>
                <td>
                    <input type="number" class="bulk-qty-input" data-code="${item.code}" 
                           value="${isOutOfStock ? 0 : 1}" min="${isOutOfStock ? 0 : 0.01}" max="${item.quantity}" step="0.01"
                           style="width: 50px; padding: 0.2rem; text-align: center; font-size: 0.8rem;" ${isOutOfStock ? 'disabled' : ''}>
                    <div style="font-size: 0.6rem; color: #888; margin-top: 2px;">Макс: ${item.quantity}</div>
                </td>
                <td style="font-size: 0.7rem;">${escapeHtml(item.unit)}</td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
    
    document.getElementById('bulkWriteOffComment').value = '';
}

// Обработчики кнопок (добавьте это в bindEvents или в конец файла)
document.getElementById('btnCloseBulkWriteOff').onclick = () => {
    document.getElementById('bulkWriteOffOverlay').classList.add('hidden');
};
document.getElementById('btnCancelBulkWriteOff').onclick = () => {
    document.getElementById('bulkWriteOffOverlay').classList.add('hidden');
};

document.getElementById('btnSubmitBulkWriteOff').onclick = async () => {
    const equipId = document.getElementById('bulkWriteOffEquipment').value;
    const comment = document.getElementById('bulkWriteOffComment').value;
    
    if (!equipId) {
        showToast('Выберите оборудование', 'error');
        return;
    }

    const inputs = document.querySelectorAll('.bulk-qty-input:not([disabled])');
    const items = [];
    let hasInvalidQty = false;
    
    for (const input of inputs) {
        const qty = parseFloat(input.value);
        const maxQty = parseFloat(input.max);
        
        if (qty > maxQty) {
            hasInvalidQty = true;
            input.style.borderColor = 'red';
            break;
        }

        if (qty > 0) {
            items.push({ code: input.dataset.code, quantity: qty });
        }
    }

    if (hasInvalidQty) {
        showToast('Количество превышает остаток на складе!', 'error');
        return;
    }

    if (items.length === 0) {
        showToast('Укажите количество хотя бы для одной позиции', 'error');
        return;
    }

    const btn = document.getElementById('btnSubmitBulkWriteOff');
    btn.disabled = true;
    btn.textContent = 'Отправка...';

    try {
        const res = await fetch('/api/write-offs/batch', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${getToken()}`
            },
            body: JSON.stringify({ items, equipment_id: parseInt(equipId), comment })
        });

        // Читаем ответ сервера
        const data = await res.json().catch(() => ({}));
        
        if (!res.ok) {
            // Показываем ту самую ошибку 400, которую прислал сервер (например, "Позиция не найдена")
            throw new Error(data.error || 'Ошибка при списании');
        }

        showToast(`✅ Создано заявок: ${data.count}`, 'success');
        document.getElementById('bulkWriteOffOverlay').classList.add('hidden');
        
        // Снимаем галочки в таблице
        document.querySelectorAll('.row-selector').forEach(cb => cb.checked = false);
        if (typeof updateActionButtons === 'function') updateActionButtons();

    } catch (err) {
        // Ярко показываем ошибку
        alert('Ошибка списания:\n\n' + err.message);
    } finally {
        btn.disabled = false;
        btn.textContent = '📤 Отправить заявку';
    }
};

(async function init() {
    await loadDirectoriesForForm();
    bindEvents();
    if (typeof initScannerButton === 'function') initScannerButton();
    if (typeof initStatsAccordion === 'function') initStatsAccordion();
    await loadData();
    updateDate();
    setInterval(updateDate, 60000);
    updateAuthUI();
})();
