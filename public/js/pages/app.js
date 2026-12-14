// app.js – основная логика главной страницы
let inventory = [];
let currentPage = 1;
let totalPages = 1;

// ========== ЗАГРУЗКА ДАННЫХ ==========
async function loadData() {
    const searchVal = document.getElementById('searchInput')?.value.trim() || '';
    const typeVal = document.getElementById('filterType')?.value || '';
    const equipVal = document.getElementById('filterEquipment')?.value || '';
    const deptVal = document.getElementById('filterDepartment')?.value || '';

    const params = {
        page: currentPage,
        limit: 50,
        search: searchVal,
        type_id: typeVal,
        equipment: equipVal,
        department_id: deptVal
    };

    const tbody = document.getElementById('tableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 2rem; color: #888;">⏳ Загрузка данных...</td></tr>';
    }
    document.getElementById('emptyState')?.classList.add('hidden');

    try {
        const res = await fetchInventory(params);
        inventory = res.data || [];
        totalPages = res.totalPages || 1;
        
        renderTable(inventory);
        updatePaginationUI();
        updateStatsFromServer(res.stats);
    } catch (e) {
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color: red; padding: 2rem;">Ошибка загрузки данных</td></tr>';
        }
        if (typeof showToast === 'function') showToast('Ошибка загрузки данных', 'error');
    }
}

function updatePaginationUI() {
    const el = document.getElementById('pageInfo');
    if (el) el.textContent = `Стр. ${currentPage} из ${totalPages || 1}`;
    
    const prevBtn = document.getElementById('btnPrevPage');
    const nextBtn = document.getElementById('btnNextPage');
    if (prevBtn) prevBtn.disabled = currentPage <= 1;
    if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
}

// ========== ДЕФОЛТНЫЙ ОТДЕЛ ==========
function setDefaultDepartment() {
    if (typeof currentUser === 'undefined' || currentUser === null) {
        setTimeout(setDefaultDepartment, 200);
        return;
    }

    const filterDept = document.getElementById('filterDepartment');
    if (!filterDept) return;

    if (currentUser.role === 'admin') {
        const broeoOpt = Array.from(filterDept.options).find(opt => opt.text.includes('БРиОЭО'));
        if (broeoOpt) {
            filterDept.value = broeoOpt.value;
        }
    } else {
        filterDept.style.display = 'none';
        if (filterDept.options.length) filterDept.value = currentUser.department_id;
    }

    currentPage = 1;
    loadData();
}

// ========== ДЕЙСТВИЯ ==========
function executeAction(action, data) {
    switch (action) {
        case 'add': openAddModal(); break;
        case 'edit': openEditModal(data); break;
        case 'delete': openConfirmDelete(data); break;
        case 'import': document.getElementById('importFileInput')?.click(); break;
    }
}

function requireAuth(action, data) {
    if (!currentUser) {
        if (typeof showLoginModal === 'function') {
            showLoginModal(() => executeAction(action, data));
        }
        return;
    }
    if (action !== 'writeoff' && !['admin', 'moderator', 'storekeeper'].includes(currentUser.role)) {
        if (typeof showToast === 'function') showToast('Недостаточно прав', 'error');
        return;
    }
    executeAction(action, data);
}

// ========== СОБЫТИЯ ==========
function bindEvents() {
    // === ПАНЕЛИ (ФИЛЬТРЫ И СТАТИСТИКА) ===
    const filterSidebar = document.getElementById('filterSidebar');
    const statsSidebar = document.getElementById('statsSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    
    const btnToggleSidebar = document.getElementById('btnToggleSidebar');
    const sidebarClose = document.getElementById('sidebarClose');
    
    const btnToggleStats = document.getElementById('btnToggleStats');
    const btnCloseStatsSidebar = document.getElementById('btnCloseStatsSidebar');

    // Функция закрытия всех панелей
    const closeAllSidebars = () => {
        if (filterSidebar) filterSidebar.classList.remove('open');
        if (statsSidebar) statsSidebar.classList.remove('active');
        if (overlay) overlay.classList.remove('show');
    };

    // Открытие левой панели (Фильтры) на мобилке
    if (btnToggleSidebar && filterSidebar && overlay) {
        btnToggleSidebar.onclick = () => {
            closeAllSidebars();
            filterSidebar.classList.add('open');
            overlay.classList.add('show');
        };
    }

    // Открытие правой панели (Статистика) на мобилке
    if (btnToggleStats && statsSidebar) {
        btnToggleStats.onclick = () => {
            if (window.innerWidth <= 1024) {
                closeAllSidebars();
                statsSidebar.classList.add('active');
                if (overlay) overlay.classList.add('show');
            } else {
                // На десктопе просто скрываем/показываем
                statsSidebar.classList.toggle('hidden-sidebar');
            }
        };
    }

    // Закрытие панелей по крестикам
    if (sidebarClose) sidebarClose.onclick = closeAllSidebars;
    if (btnCloseStatsSidebar) btnCloseStatsSidebar.onclick = closeAllSidebars;
    
    // Закрытие по клику на затемнение
    if (overlay) overlay.onclick = closeAllSidebars;

    // === ПОИСК И ФИЛЬТРЫ ===
    if (typeof initSearchHistory === 'function') initSearchHistory('searchInput');

    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.oninput = debounce(() => {
            currentPage = 1;
            loadData();
        }, 400);
    }

    const filterType = document.getElementById('filterType');
    if (filterType) filterType.onchange = () => { currentPage = 1; loadData(); };

    const filterEquip = document.getElementById('filterEquipment');
    if (filterEquip) filterEquip.onchange = () => { currentPage = 1; loadData(); };

    const filterDept = document.getElementById('filterDepartment');
    if (filterDept) filterDept.onchange = () => { currentPage = 1; loadData(); };

    // Кнопка сброса
    const btnReset = document.getElementById('btnResetFilters');
    if (btnReset) btnReset.onclick = () => {
        if (searchInput) searchInput.value = '';
        if (filterType) filterType.value = '';
        if (filterEquip) filterEquip.value = '';
        if (filterDept) filterDept.value = '';
        currentPage = 1;
        loadData();
        closeAllSidebars();
    };

    // === ПАГИНАЦИЯ ===
    const btnPrev = document.getElementById('btnPrevPage');
    if (btnPrev) btnPrev.onclick = () => { if (currentPage > 1) { currentPage--; loadData(); } };

    const btnNext = document.getElementById('btnNextPage');
    if (btnNext) btnNext.onclick = () => { if (currentPage < totalPages) { currentPage++; loadData(); } };

    // === СОРТИРОВКА ===
    document.querySelectorAll('thead th[data-sort]').forEach(th => th.onclick = () => {
        const key = th.dataset.sort;
        if (sortConfig.key === key) sortConfig.direction = sortConfig.direction === 'asc' ? 'desc' : 'asc';
        else { sortConfig.key = key; sortConfig.direction = 'asc'; }
        renderTable(inventory);
    });

    // === МЕНЮ «ФАЙЛЫ» ===
    const btnFileActions = document.getElementById('btnFileActions');
    const fileActionsMenu = document.getElementById('fileActionsMenu');
    
    if (btnFileActions && fileActionsMenu) {
        btnFileActions.onclick = (e) => {
            e.stopPropagation();
            fileActionsMenu.classList.toggle('hidden');
        };

        document.addEventListener('click', (e) => {
            if (fileActionsMenu && !fileActionsMenu.contains(e.target) && e.target !== btnFileActions) {
                fileActionsMenu.classList.add('hidden');
            }
        });
    }

    const btnImport = document.getElementById('btnImport');
    if (btnImport) btnImport.onclick = () => {
        if (fileActionsMenu) fileActionsMenu.classList.add('hidden');
        requireAuth('import');
    };

    const btnExportExcel = document.getElementById('btnExportExcel');
    if (btnExportExcel) btnExportExcel.onclick = () => {
        if (fileActionsMenu) fileActionsMenu.classList.add('hidden');
        exportExcel(inventory);
    };

    const btnExportCSV = document.getElementById('btnExportCSV');
    if (btnExportCSV) btnExportCSV.onclick = () => {
        if (fileActionsMenu) fileActionsMenu.classList.add('hidden');
        exportCSV(inventory);
    };

    // === КНОПКИ ДЕЙСТВИЙ ===
    document.getElementById('btnAdd')?.addEventListener('click', () => requireAuth('add'));

    const btnItemStats = document.getElementById('btnItemStats');
    if (btnItemStats) btnItemStats.onclick = () => {
        const checked = document.querySelector('.row-selector:checked');
        if (checked) showItemStats(checked.dataset.code);
        else if (typeof showToast === 'function') showToast('Выберите позицию', 'error');
    };

    const btnEdit = document.getElementById('btnEdit');
    if (btnEdit) btnEdit.onclick = () => {
        const checked = document.querySelector('.row-selector:checked');
        if (checked) requireAuth('edit', checked.dataset.code);
    };

    const btnDelete = document.getElementById('btnDeleteSelected');
    if (btnDelete) btnDelete.onclick = () => {
        const checked = document.querySelector('.row-selector:checked');
        if (checked) requireAuth('delete', checked.dataset.code);
    };

    const btnWriteOff = document.getElementById('btnWriteOff');
    if (btnWriteOff) btnWriteOff.onclick = () => {
        const checkedBoxes = Array.from(document.querySelectorAll('.row-selector:checked'));
        if (checkedBoxes.length === 0) {
            if (typeof showToast === 'function') showToast('Выберите хотя бы одну позицию', 'error');
            return;
        }
        openBulkWriteOffModal(checkedBoxes.map(cb => cb.dataset.code));
    };

    // === ИМПОРТ ===
    const importInput = document.getElementById('importFileInput');
    if (importInput) importInput.onchange = async (e) => {
        if (!currentUser || !['moderator', 'admin', 'storekeeper'].includes(currentUser.role)) {
            if (typeof showToast === 'function') showToast('Требуется авторизация', 'error');
            e.target.value = '';
            return;
        }
        if (e.target.files[0]) {
            const file = e.target.files[0];
            const ext = file.name.split('.').pop().toLowerCase();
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
                if (departmentId) formData.append('department_id', departmentId);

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
                if (typeof showToast === 'function') {
                    showToast(`✅ Импортировано: ${result.count}`, 'success');
                    if (result.skippedCount) showToast(`Пропущено: ${result.skippedCount}`, 'warning');
                }
                
                currentPage = 1;
                await loadData();
                if (typeof loadDirectoriesForForm === 'function') await loadDirectoriesForForm();
            } catch (err) {
                if (typeof showToast === 'function') showToast(err.message, 'error');
            }
            e.target.value = '';
        }
    };

    // === МОДАЛКИ ===
    const btnSubmit = document.getElementById('btnSubmit');
    if (btnSubmit) {
        const form = document.getElementById('itemForm');
        if (form) form.onsubmit = submitForm;
    }

    const btnCancel = document.getElementById('btnCancel');
    if (btnCancel) btnCancel.onclick = () => document.getElementById('modalOverlay')?.classList.add('hidden');

    const btnCloseView = document.getElementById('btnCloseView');
    if (btnCloseView) btnCloseView.onclick = () => document.getElementById('viewModalOverlay')?.classList.add('hidden');

    const btnConfirmDelete = document.getElementById('btnConfirmDelete');
    if (btnConfirmDelete) btnConfirmDelete.onclick = executeDelete;

    const btnConfirmCancel = document.getElementById('btnConfirmCancel');
    if (btnConfirmCancel) btnConfirmCancel.onclick = () => document.getElementById('confirmOverlay')?.classList.add('hidden');

    const btnCloseItemStats = document.getElementById('btnCloseItemStats');
    if (btnCloseItemStats) {
        btnCloseItemStats.addEventListener('click', () => {
            document.getElementById('itemStatsOverlay')?.classList.add('hidden');
        });
    }

    // === ESCAPE ===
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            document.getElementById('itemStatsOverlay')?.classList.add('hidden');
            document.getElementById('modalOverlay')?.classList.add('hidden');
            document.getElementById('viewModalOverlay')?.classList.add('hidden');
            document.getElementById('confirmOverlay')?.classList.add('hidden');
            if (typeof stopScanner === 'function') stopScanner();
        }
    });
}

function updateDate() {
    const el = document.getElementById('currentDate');
    if (el) el.textContent = new Date().toLocaleDateString('ru-RU', {
        weekday:'short', day:'2-digit', month:'long', year:'numeric'
    });
}

// ========== МАССОВОЕ СПИСАНИЕ ==========
async function openBulkWriteOffModal(codes) {
    const overlay = document.getElementById('bulkWriteOffOverlay');
    const tbody = document.getElementById('bulkWriteOffItemsBody');
    const equipSelect = document.getElementById('bulkWriteOffEquipment');
    
    if (!overlay || !tbody || !equipSelect) return;

    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;">Загрузка...</td></tr>';
    overlay.classList.remove('hidden');

    // 1. Загружаем оборудование (если еще не загружено)
    if (equipSelect.options.length <= 1) {
        try {
            const res = await fetch('/api/directories/equipment', {
                headers: { 'Authorization': `Bearer ${getToken()}` }
            });
            if (res.ok) {
                const equips = await res.json();
                equipSelect.innerHTML = '<option value="">— Выберите оборудование —</option>' + 
                    equips.map(e => `<option value="${e.id}">${escapeHtml(e.name)}</option>`).join('');
            }
        } catch (e) { console.error(e); }
    }

    // 2. Формируем список выбранных позиций
    let html = '';
    for (const code of codes) {
        const item = inventory.find(i => i.code === code);
        if (!item) continue;
        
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
    
    // Очищаем комментарий
    const commentEl = document.getElementById('bulkWriteOffComment');
    if (commentEl) commentEl.value = '';
}

// ========== СТАРТ ==========
(async function init() {
    if (typeof loadDirectoriesForForm === 'function') await loadDirectoriesForForm();
    bindEvents();
    
    if (typeof initScannerButton === 'function') initScannerButton();
    if (typeof initStatsAccordion === 'function') initStatsAccordion();
    
    updateDate();
    setInterval(updateDate, 60000);
    
    if (typeof updateAuthUI === 'function') updateAuthUI();
})();
