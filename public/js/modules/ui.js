// ui.js – отрисовка таблицы, статистика, работа со справочниками

let selectedRowCode = null;
let allTypes = [];
let allEquipments = [];

// ========== ЗАГРУЗКА СПРАВОЧНИКОВ ==========
async function loadDirectoriesForForm() {
  try {
    const [typesRes, equipsRes] = await Promise.all([
      fetch('/api/directories/types'),
      fetch('/api/directories/equipment')
    ]);

    if (typesRes.ok) {
      const data = await typesRes.json();
      allTypes = Array.isArray(data) ? data : [];
    } else {
      allTypes = [];
    }

    if (equipsRes.ok) {
      const data = await equipsRes.json();
      allEquipments = Array.isArray(data) ? data : [];
    } else {
      allEquipments = [];
    }

    // Заполняем форму добавления/редактирования
    const typeSelect = document.getElementById('formType');
    if (typeSelect) {
      typeSelect.innerHTML = '<option value="">— Выберите —</option>' +
        allTypes.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
    }
    const equipSelect = document.getElementById('formEquipments');
    if (equipSelect) {
      equipSelect.innerHTML = '<option value="">— Без оборудования —</option>' +
        allEquipments.map(e => `<option value="${e.id}">${escapeHtml(e.name)}</option>`).join('');
    }

    // Фильтры на главной странице
    const filterType = document.getElementById('filterType');
    if (filterType) {
      const currentVal = filterType.value;
      filterType.innerHTML = '<option value="">🔧 Все типы</option>' +
        allTypes.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
      filterType.value = currentVal || '';
    }
    const filterEquip = document.getElementById('filterEquipment');
    if (filterEquip) {
      const currentVal = filterEquip.value;
      filterEquip.innerHTML = '<option value="">🏭 Всё оборудование</option>' +
        allEquipments.map(e => `<option value="${escapeHtml(e.name)}">${escapeHtml(e.name)}</option>`).join('');
      filterEquip.value = currentVal || '';
    }
  } catch (err) {
    allTypes = [];
    allEquipments = [];
    console.error('Ошибка загрузки справочников:', err);
  }
  
  const filterDept = document.getElementById('filterDepartment');
  if (filterDept) {
    try {
      const deptRes = await fetch('/api/directories/departments');
      if (deptRes.ok) {
        const depts = await deptRes.json();
        filterDept.innerHTML = '<option value="">🏢 Все отделы</option>' +
          depts.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
      }
    } catch (e) {
      console.error('Ошибка загрузки отделов для фильтра', e);
    }
  }
  
  const importDept = document.getElementById('importDepartment');
  if (importDept) {
    try {
      const deptRes = await fetch('/api/directories/departments');
      if (deptRes.ok) {
        const depts = await deptRes.json();
        importDept.innerHTML = '<option value="">🏢 Отдел импорта (по умолчанию мой)</option>' +
          depts.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
      }
    } catch (e) {
      console.error('Ошибка загрузки отделов для импорта', e);
    }
  }

  // Устанавливаем отдел по умолчанию после загрузки справочников
  if (typeof setDefaultDepartment === 'function') {
    setDefaultDepartment();
  }
}

// ========== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ==========
function getTypeName(typeId) {
  const found = allTypes.find(t => t.id == typeId);
  return found ? found.name : '—';
}

function getEquipmentName(equipId) {
  const found = allEquipments.find(e => e.id == equipId);
  return found ? found.name : '—';
}

// ========== ТАБЛИЦА ==========
function renderTable(data) {
    const tbody = document.getElementById('tableBody');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    if (data.length === 0) {
      document.getElementById('emptyState')?.classList.remove('hidden');
    } else {
      document.getElementById('emptyState')?.classList.add('hidden');
    }
    
    data.forEach(item => {
        const tr = document.createElement('tr');
        const q = Number(item.quantity);
        let qc = 'normal';
        if (q <= 1) qc = 'critical';
        else if (q <= 2) qc = 'low';
        if (q <= 2) tr.classList.add('low-stock');

        const typeName = item.type_name || getTypeName(item.type_id);

        tr.innerHTML = `
            <td><input type="checkbox" class="row-selector" data-code="${escapeHtml(item.code)}"></td>
            <td class="code-cell code-link" data-code="${escapeHtml(item.code)}" style="cursor:pointer; text-decoration: underline;">${escapeHtml(item.code)}</td>
            <td>${escapeHtml(item.name)}</td>
            <td>${escapeHtml(item.model || '')}</td>
            <td><span class="type-badge">${escapeHtml(typeName)}</span></td>
            <td>
                <span class="qty-badge ${qc}">${formatQty(q)}</span>
                <span style="font-size: 0.8rem; color: var(--text-secondary); margin-left: 4px;">${escapeHtml(item.unit)}</span>
            </td>
            <td>${escapeHtml(item.date)}</td>
        `;
        tbody.appendChild(tr);
    });

    document.querySelectorAll('.row-selector').forEach(cb => {
        cb.addEventListener('change', function() {
            updateActionButtons();
        });
    });

    document.querySelectorAll('.code-link').forEach(el => {
        el.addEventListener('click', (e) => {
            if (e.target.tagName === 'INPUT') return;
            showItemDetails(el.dataset.code);
        });
    });
}

function updateActionButtons() {
    const checkedBoxes = document.querySelectorAll('.row-selector:checked');
    const count = checkedBoxes.length;
    const hasSelection = count > 0;

    ['btnEdit', 'btnWriteOff', 'btnDeleteSelected', 'btnItemStats'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
            if (id === 'btnEdit' || id === 'btnItemStats') {
                btn.disabled = count !== 1;
                if (count !== 1) btn.classList.add('disabled'); else btn.classList.remove('disabled');
            } else {
                btn.disabled = !hasSelection;
                if (hasSelection) btn.classList.remove('disabled'); else btn.classList.add('disabled');
            }
        }
    });
}

function updateStatsFromServer(stats) {
    if (!stats) return;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('statTotal', stats.total || 0);
    set('statLow', stats.low || 0);
    set('statLastDate', stats.last_date ? new Date(stats.last_date).toLocaleDateString('ru-RU') : '—');
    set('statTotalPcs', stats.total_pcs || 0);
    set('statQtyPcs', formatQty(Number(stats.qty_pcs || 0)));
    set('statTotalM', stats.total_m || 0);
    set('statQtyM', formatQty(Number(stats.qty_m || 0)));
}

function initStatsAccordion() {
    const accordion = document.getElementById('statsAccordion');
    const header = document.getElementById('statsHeader');
    if (!accordion || !header) return;

    accordion.classList.add('collapsed');
    header.addEventListener('click', () => {
        accordion.classList.toggle('collapsed');
    });
}
