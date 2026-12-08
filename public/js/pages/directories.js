// Убраны конфликтующие const $ и const API

function authHeaders() {
  return { 'Authorization': `Bearer ${token}` };
}

async function loadTypes() {
  try {
    const res = await fetch('/api/directories/types', { headers: authHeaders() });
    if (!res.ok) throw new Error('Ошибка загрузки типов');
    const types = await res.json();
    const tbody = $('#typesTable tbody');
    tbody.innerHTML = types.map(t => `
      <tr>
        <td>${t.id}</td>
        <td><input type="text" value="${escapeHtml(t.name)}" data-id="${t.id}" class="type-edit"></td>
        <td>
          <button class="btn btn-sm btn-outline save-type" data-id="${t.id}">💾</button>
          <button class="btn btn-sm btn-danger delete-type" data-id="${t.id}">🗑️</button>
        </td>
      </tr>
    `).join('');
  } catch (e) {
    showToast('Не удалось загрузить типы', 'error');
  }
}

async function loadEquipment() {
  try {
    const res = await fetch('/api/directories/equipment', { headers: authHeaders() });
    if (!res.ok) throw new Error('Ошибка загрузки оборудования');
    const equips = await res.json();
    const tbody = $('#equipTable tbody');
    tbody.innerHTML = equips.map(e => `
      <tr>
        <td>${e.id}</td>
        <td><input type="text" value="${escapeHtml(e.name)}" data-id="${e.id}" class="equip-edit"></td>
        <td>
          <button class="btn btn-sm btn-outline save-equip" data-id="${e.id}">💾</button>
          <button class="btn btn-sm btn-danger delete-equip" data-id="${e.id}">🗑️</button>
        </td>
      </tr>
    `).join('');
  } catch (e) {
    showToast('Не удалось загрузить оборудование', 'error');
  }
}

// Очистка неиспользуемых типов
document.getElementById('cleanupTypes')?.addEventListener('click', async () => {
  if (!confirm('Удалить все типы, которые не привязаны ни к одной запчасти?')) return;
  try {
    const res = await fetch('/api/directories/types/cleanup', {
      method: 'DELETE',
      headers: authHeaders()
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Ошибка');
    loadTypes();
    showToast('Неиспользуемые типы удалены');
  } catch (e) {
    showToast('Ошибка: ' + e.message, 'error');
  }
});

// Очистка неиспользуемого оборудования
document.getElementById('cleanupEquip')?.addEventListener('click', async () => {
  if (!confirm('Удалить всё оборудование, которое не привязано к запчастям или списаниям?')) return;
  try {
    const res = await fetch('/api/directories/equipment/cleanup', {
      method: 'DELETE',
      headers: authHeaders()
    });
    if (!res.ok) throw new Error((await res.json()).error || 'Ошибка');
    loadEquipment();
    showToast('Неиспользуемое оборудование удалено');
  } catch (e) {
    showToast('Ошибка: ' + e.message, 'error');
  }
});

// Добавление типа
$('#addType')?.addEventListener('click', async () => {
  const name = $('#newTypeName').value.trim();
  if (!name) return showToast('Введите название типа', 'error');
  try {
    const res = await fetch('/api/directories/types', {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    if (!res.ok) throw new Error((await res.json()).error);
    $('#newTypeName').value = '';
    loadTypes();
  } catch (e) {
    showToast('Ошибка: ' + e.message, 'error');
  }
});

// Добавление оборудования
$('#addEquip')?.addEventListener('click', async () => {
  const name = $('#newEquipName').value.trim();
  if (!name) return showToast('Введите название оборудования', 'error');
  try {
    const res = await fetch('/api/directories/equipment', {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    if (!res.ok) throw new Error((await res.json()).error);
    $('#newEquipName').value = '';
    loadEquipment();
  } catch (e) {
    showToast('Ошибка: ' + e.message, 'error');
  }
});

// Делегирование событий для сохранения и удаления
document.addEventListener('click', async (e) => {
  const target = e.target;

  if (target.classList.contains('save-type')) {
    const id = target.dataset.id;
    const input = document.querySelector(`input.type-edit[data-id="${id}"]`);
    const name = input.value.trim();
    if (!name) return;
    try {
      const res = await fetch(`/api/directories/types/${id}`, {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (!res.ok) throw new Error((await res.json()).error);
      loadTypes();
    } catch (e) { showToast('Ошибка: ' + e.message, 'error'); }
    
  } else if (target.classList.contains('delete-type')) {
    if (!confirm('Удалить тип?')) return;
    const id = target.dataset.id;
    try {
      const res = await fetch(`/api/directories/types/${id}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error((await res.json()).error);
      loadTypes();
    } catch (e) { showToast('Ошибка: ' + e.message, 'error'); }
    
  } else if (target.classList.contains('save-equip')) {
    const id = target.dataset.id;
    const input = document.querySelector(`input.equip-edit[data-id="${id}"]`);
    const name = input.value.trim();
    if (!name) return;
    try {
      const res = await fetch(`/api/directories/equipment/${id}`, {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (!res.ok) throw new Error((await res.json()).error);
      loadEquipment();
    } catch (e) { showToast('Ошибка: ' + e.message, 'error'); }
    
  } else if (target.classList.contains('delete-equip')) {
    if (!confirm('Удалить оборудование?')) return;
    const id = target.dataset.id;
    try {
      const res = await fetch(`/api/directories/equipment/${id}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error((await res.json()).error);
      loadEquipment();
    } catch (e) { showToast('Ошибка: ' + e.message, 'error'); }
  }
});

// Инициализация аккордеона
document.querySelectorAll('.accordion-header').forEach(header => {
  header.addEventListener('click', () => {
    const accordion = header.closest('.accordion');
    accordion.classList.toggle('collapsed');
  });
});

// Запуск загрузок
if (typeof token !== 'undefined' && token) {
  loadTypes();
  loadEquipment();
}
