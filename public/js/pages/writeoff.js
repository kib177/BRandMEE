(function() {
    const token = localStorage.getItem('token');
    if (!token) {
        window.location.href = '/welcome.html';
        return;
    }

    document.addEventListener('DOMContentLoaded', async () => {
        // 1. Получаем код позиции из URL (если перешли со склада)
        const urlParams = new URLSearchParams(window.location.search);
        const code = urlParams.get('code');
        
        if (code) {
            document.getElementById('selectedCode').value = code;
            // Загружаем название позиции для красоты
            try {
                const res = await fetch(`/api/inventory/${encodeURIComponent(code)}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) {
                    const item = await res.json();
                    document.getElementById('selectedItem').value = `${item.name} [${item.model || ''}]`;
                } else {
                    document.getElementById('selectedItem').value = code;
                }
            } catch (e) {
                document.getElementById('selectedItem').value = code;
            }
        }

        // 2. Загружаем список оборудования для выпадающего списка
        try {
            const res = await fetch('/api/directories/equipment', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const equips = await res.json();
                const sel = document.getElementById('equipment');
                sel.innerHTML = '<option value="">— Выберите —</option>' + 
                    equips.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
            }
        } catch (e) {
            console.error('Ошибка загрузки оборудования', e);
        }

        // 3. Обработка отправки формы
        const form = document.getElementById('writeoffForm'); // Если это форма
        const btn = document.getElementById('submitWriteOff');
        const msgEl = document.getElementById('message');

        // Если обернуто в форму, перехватываем submit, иначе вешаем на кнопку
        const handleSubmit = async (e) => {
            if (e) e.preventDefault();
            
            const qty = parseFloat(document.getElementById('quantity').value);
            const equipId = document.getElementById('equipment').value;
            const comment = document.getElementById('comment').value;
            const itemCode = document.getElementById('selectedCode').value;

            if (!qty || qty <= 0) {
                msgEl.textContent = 'Укажите корректное количество';
                msgEl.style.color = 'red';
                return;
            }
            if (!equipId) {
                msgEl.textContent = 'Выберите оборудование';
                msgEl.style.color = 'red';
                return;
            }

            msgEl.textContent = 'Отправка...';
            msgEl.style.color = '#333';

            try {
                const res = await fetch('/api/write-offs', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}` // КРИТИЧЕСКИ ВАЖНО! Теперь сервер вас узнает
                    },
                    body: JSON.stringify({
                        item_code: itemCode,
                        quantity: qty,
                        equipment_id: parseInt(equipId),
                        comment: comment
                        // requested_by больше не передаем, сервер берет имя из токена!
                    })
                });

                const data = await res.json();
                
                if (!res.ok) {
                    throw new Error(data.error || 'Ошибка сервера');
                }

                msgEl.textContent = '✅ Заявка на списание успешно создана!';
                msgEl.style.color = 'green';
                
                // Возвращаем пользователя на главную через 1.5 секунды
                setTimeout(() => { window.location.href = '/index.html'; }, 1500);

            } catch (err) {
                msgEl.textContent = '❌ ' + err.message;
                msgEl.style.color = 'red';
            }
        };

        if (form) {
            form.addEventListener('submit', handleSubmit);
        } else if (btn) {
            btn.addEventListener('click', handleSubmit);
        }
    });
})();
