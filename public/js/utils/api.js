 const API_BASE = '/api/inventory';

async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
        ...options,
        headers: {
            ...options.headers,
            'Authorization': `Bearer ${getToken()}`
        }
    });
    if (res.status === 401) {
        logout();
        throw new Error('Сессия истекла. Пожалуйста, войдите заново.');
    }
    return res;
}

async function fetchInventory(params = {}) {
  const url = new URL(API_BASE, window.location.origin);
  Object.entries(params).forEach(([k,v]) => { 
      if (v !== '' && v !== null && v !== undefined) url.searchParams.set(k, v); 
  });
  
  const res = await fetch(url, {
    headers: { 'Authorization': `Bearer ${getToken()}` }
  });
  if (!res.ok) throw new Error('Ошибка загрузки');
  return res.json();
}

async function saveItem(item, isEdit = false) {
    const url = isEdit 
        ? `${API_BASE}/${encodeURIComponent(item.code)}` 
        : API_BASE;
    const method = isEdit ? 'PUT' : 'POST';

    const res = await fetch(url, {
        method: method,
        headers: { 
            'Content-Type': 'application/json', 
            'Authorization': `Bearer ${getToken()}` 
        },
        body: JSON.stringify(item)
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Ошибка сохранения');
    }
    return res.json();
}

async function importExcelFile(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/inventory/import-excel', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${getToken()}` },
    body: formData
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error || 'Ошибка импорта Excel');
  }
  return res.json();
}

async function saveBulkItems(items) {
    await fetch(`${API_BASE}/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${getToken()}` },
        body: JSON.stringify(items)
    });
}

async function deleteItem(code, departmentId) {
    let url = `${API_BASE}/${encodeURIComponent(code)}`;
    if (departmentId) {
        url += `?department_id=${encodeURIComponent(departmentId)}`;
    }
    const res = await fetch(url, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${getToken()}` }
    });
    
    // ПРОВЕРКА ОШИБОК
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Ошибка удаления');
    }
    return res.json();
}

async function verifyPassword(password) {
    const res = await fetch(`${API_BASE}/auth`, {
        method: 'POST',
        headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${getToken()}` // ДОБАВЛЕН ТОКЕН
        },
        body: JSON.stringify({ password })
    });
    if (!res.ok) throw new Error('Неверный пароль');
    return res.json();
}

async function importCSVFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/import-csv`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${getToken()}` },
        body: formData
    });
    if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Ошибка импорта');
    }
    return res.json();
}
