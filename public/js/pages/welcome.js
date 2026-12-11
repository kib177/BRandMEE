document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('loginForm');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const errorMsg = document.getElementById('loginError');

    // 1. ВОССТАНАВЛИВАЕМ ЛОГИН ПРИ ЗАГРУЗКЕ СТРАНИЦЫ
    const savedUsername = localStorage.getItem('last_username');
    if (savedUsername && usernameInput) {
        usernameInput.value = savedUsername;
        // Если логин уже есть, ставим курсор сразу в поле пароля
        if (passwordInput) passwordInput.focus();
    } else if (usernameInput) {
        // Если логина нет, фокус на поле логина
        usernameInput.focus();
    }

    if (!form) return;

    // 2. ОБРАБОТКА ОТПРАВКИ ФОРМЫ
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errorMsg) errorMsg.style.display = 'none';

        const username = usernameInput.value.trim();
        const password = passwordInput.value;

        if (!username || !password) return;

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });

            if (!res.ok) {
                if (errorMsg) errorMsg.style.display = 'block';
                return;
            }

            const data = await res.json();
            
            localStorage.setItem('last_username', username);

            localStorage.setItem('token', data.token);
            window.location.href = '/'; // или /index.html

        } catch (err) {
            console.error('Ошибка входа:', err);
            if (errorMsg) {
                errorMsg.textContent = 'Ошибка сети. Попробуйте позже.';
                errorMsg.style.display = 'block';
            }
        }
    });
});
