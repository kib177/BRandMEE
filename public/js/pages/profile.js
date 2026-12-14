document.addEventListener('DOMContentLoaded', async () => {
    const token = localStorage.getItem('token');
    if (!token) {
        window.location.href = '/welcome.html';
        return;
    }

    try {
        const res = await fetch('/api/profile/stats', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Ошибка загрузки');
        const data = await res.json();

        // 1. Заполняем шапку
        document.getElementById('profileName').textContent = data.user.name;
        document.getElementById('profileRole').textContent = `Роль: ${data.user.role}`;
        document.getElementById('profileAvatar').textContent = data.user.name.charAt(0).toUpperCase();

        // 2. Заполняем личную статистику
        document.getElementById('myTotalReq').textContent = data.myStats.total;
        document.getElementById('myPendingReq').textContent = data.myStats.pending;
        document.getElementById('myApprovedReq').textContent = data.myStats.approved;
        document.getElementById('myItems').textContent = data.myStats.items;

        // 3. Заполняем статистику руководителя (если есть)
        if (data.managerStats) {
            document.getElementById('managerSection').style.display = 'block';
            document.getElementById('globalPending').textContent = data.managerStats.globalPending;
            document.getElementById('globalWrittenOff').textContent = data.managerStats.globalWrittenOff;
            document.getElementById('invItems').textContent = data.managerStats.inventoryItems;
            document.getElementById('invQty').textContent = data.managerStats.inventoryQty;
        }

        // 4. Заполняем таблицу последних заявок
        renderRecentTable(data.recent);

    } catch (err) {
        console.error(err);
        showToast('Не удалось загрузить данные профиля', 'error');
    }
});

function renderRecentTable(rows) {
    const tbody = document.querySelector('#recentTable tbody');
    if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">У вас еще нет заявок</td></tr>';
        return;
    }

    const statusMap = { 'pending': 'Ожидает', 'approved': 'Подтверждено', 'rejected': 'Отклонено' };

    tbody.innerHTML = rows.map(r => `
        <tr>
            <td style="font-size:0.8rem;">${new Date(r.requested_at).toLocaleDateString('ru')}</td>
            <td><span class="type-badge">${escapeHtml(r.item_code)}</span></td>
            <td>${escapeHtml(r.item_name)}</td>
            <td style="text-align:center;"><b>${r.quantity}</b> ${escapeHtml(r.unit)}</td>
            <td style="font-size:0.8rem;">${escapeHtml(r.equipment_name || '—')}</td>
            <td><span class="status-badge ${r.status}">${statusMap[r.status] || r.status}</span></td>
        </tr>
    `).join('');
}
