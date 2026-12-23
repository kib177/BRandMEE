// export.js – экспорт данных в Excel и CSV (через сервер, все позиции)

function getExportFilters() {
    return {
        search:      document.getElementById('searchInput')?.value.trim() || '',
        type_id:     document.getElementById('filterType')?.value || '',
        equipment:   document.getElementById('filterEquipment')?.value || '',
        department_id: document.getElementById('filterDepartment')?.value || ''
    };
}

async function exportExcel() {
    const filters = getExportFilters();
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });

    try {
        if (typeof showToast === 'function') showToast('⏳ Формирование Excel...', 'info');
        const res = await fetch(`/api/inventory/export-excel?${params}`, {
            headers: { 'Authorization': `Bearer ${getToken()}` }
        });
        if (!res.ok) throw new Error('Ошибка экспорта');

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sklad_${new Date().toISOString().slice(0, 10)}.xlsx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        if (typeof showToast === 'function') showToast('✅ Excel-отчёт сохранён', 'success');
    } catch (e) {
        console.error(e);
        if (typeof showToast === 'function') showToast('Ошибка экспорта: ' + e.message, 'error');
    }
}

async function exportCSV() {
    const filters = getExportFilters();
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });

    try {
        if (typeof showToast === 'function') showToast('⏳ Формирование CSV...', 'info');
        const res = await fetch(`/api/inventory/export-csv?${params}`, {
            headers: { 'Authorization': `Bearer ${getToken()}` }
        });
        if (!res.ok) throw new Error('Ошибка экспорта');

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sklad_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        if (typeof showToast === 'function') showToast('✅ CSV-отчёт сохранён', 'success');
    } catch (e) {
        console.error(e);
        if (typeof showToast === 'function') showToast('Ошибка экспорта: ' + e.message, 'error');
    }
}
