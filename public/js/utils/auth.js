// auth.js – управление авторизацией, роли, localStorage (сессия 5 дней)

var currentUser = null;   // глобальная переменная
var token = localStorage.getItem('token');   // глобальная переменная

// Сразу скрываем элементы, требующие авторизации
(function hideRestrictedElements() {
    document.querySelectorAll('.auth-required, .moderator-only, .admin-only, .storekeeper-only').forEach(el => {
        el.style.display = 'none';
    });
})();

function logout() {
    const oldToken = token; // Сохраняем токен ДО того, как занулить
    token = null;
    currentUser = null;
    
    if (oldToken) {
        fetch('/api/auth/logout', { 
            method: 'POST', 
            headers: { 'Authorization': `Bearer ${oldToken}` } 
        }).catch(() => {});
    }
    
    localStorage.removeItem('token');
    updateAuthUI();
    if (!window.location.pathname.includes('welcome.html')) {
        window.location.href = '/welcome.html';
    }
}

async function checkAuth() {
    if (!token) {
        if (!window.location.pathname.includes('welcome.html')) {
            window.location.href = '/welcome.html';
        }
        return;
    }
    try {
        const res = await fetch('/api/auth/me', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) {
            logout();
            return;
        }
        const data = await res.json();
        currentUser = data.user;
        updateAuthUI();
    } catch (e) {
        // При сетевой ошибке НЕ выкидываем пользователя, просто пишем в консоль
        console.warn('Ошибка проверки авторизации (возможно, нет сети):', e);
    }
}

function showLoginModal(onSuccess) {
    let overlay = document.getElementById('loginOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'loginOverlay';
        overlay.className = 'modal-overlay hidden';
        overlay.innerHTML = `
            <div class="modal" style="max-width: 400px; text-align: center;">
                <span style="font-size: 2rem;">🔐</span>
                <h2>Вход в систему</h2>
                <div class="form-group">
                    <input type="text" id="loginUsername" placeholder="Имя пользователя" autocomplete="off">
                </div>
                <div class="form-group">
                    <input type="password" id="loginPassword" placeholder="Пароль">
                </div>
                <div class="form-error" id="loginError" style="display:none;">Неверное имя или пароль</div>
                <div class="form-actions">
                    <button class="btn btn-outline" id="btnLoginCancel">Отмена</button>
                    <button class="btn btn-primary" id="btnLoginSubmit">Войти</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        document.getElementById('btnLoginCancel').addEventListener('click', () => overlay.classList.add('hidden'));
        document.getElementById('btnLoginSubmit').addEventListener('click', async () => {
            const username = document.getElementById('loginUsername').value.trim();
            const password = document.getElementById('loginPassword').value;
            if (!username || !password) return;
            try {
                const res = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });
                if (!res.ok) {
                    document.getElementById('loginError').style.display = 'block';
                    return;
                }
                const data = await res.json();
                token = data.token;
                currentUser = data.user;
                localStorage.setItem('token', token);
                overlay.classList.add('hidden');
                updateAuthUI();
                if (onSuccess) onSuccess();
                window.location.reload();
            } catch (e) {
                document.getElementById('loginError').style.display = 'block';
            }
        });
    }
    overlay.classList.remove('hidden');
    document.getElementById('loginUsername').value = '';
    document.getElementById('loginPassword').value = '';
    document.getElementById('loginError').style.display = 'none';
    document.getElementById('loginUsername').focus();
}

// Обновление интерфейса при изменении авторизации
function updateAuthUI() {
    const isLoggedIn = !!currentUser;
    const role = currentUser?.role;

    // Обновляем видимость основных элементов
    document.querySelectorAll('.auth-required').forEach(el => {
        el.style.display = isLoggedIn ? '' : 'none';
    });
    document.querySelectorAll('.moderator-only').forEach(el => {
        el.style.display = (isLoggedIn && (role === 'moderator' || role === 'admin')) ? '' : 'none';
    });
    document.querySelectorAll('.admin-only').forEach(el => {
        el.style.display = (isLoggedIn && role === 'admin') ? '' : 'none';
    });
    document.querySelectorAll('.storekeeper-only').forEach(el => {
        el.style.display = (isLoggedIn && (role === 'storekeeper' || role === 'moderator' || role === 'admin')) ? '' : 'none';
    });

    // Обновляем текст в шапке
    const authDot = document.getElementById('authDot');
    const authLabel = document.getElementById('authLabel');
    if (authDot && authLabel) {
        if (isLoggedIn) {
            authDot.classList.remove('locked');
            authLabel.textContent = currentUser.display_name || currentUser.username;
        } else {
            authDot.classList.add('locked');
            authLabel.textContent = 'Не авторизован';
        }
    }

    // Кнопка входа/выхода
    let loginBtn = document.getElementById('btnLoginLogout');
    if (!loginBtn) {
        loginBtn = document.createElement('button');
        loginBtn.id = 'btnLoginLogout';
        loginBtn.className = 'btn btn-sm btn-outline';
        loginBtn.style.color = '#1a3c5e';
        loginBtn.style.borderColor = 'rgba(255,255,255,0.7)';
        const headerInner = document.querySelector('.header-inner');
        if (headerInner) headerInner.appendChild(loginBtn);
    }
    if (isLoggedIn) {
        loginBtn.textContent = 'Выйти';
        loginBtn.onclick = logout;
    } else {
        loginBtn.textContent = 'Войти';
        loginBtn.onclick = () => showLoginModal();
    }

    // Обновляем видимость пунктов бургер-меню
    updateMenuVisibility(isLoggedIn, role);

    if (typeof updateActionButtons === 'function') {
        updateActionButtons();
    }
}

// Показ/скрытие пунктов меню в зависимости от роли
function updateMenuVisibility(isLoggedIn, role) {
    // Находим все элементы меню
    const elWriteoffs = document.querySelector('.menu-writeoffs');
    const elUsers = document.querySelector('.menu-users');
    const elDirectories = document.querySelector('.menu-directories');
    const elMailing = document.querySelector('.menu-mailing');
    const elBackup = document.querySelector('.menu-backup');
    const elIncidents = document.querySelector('.menu-incidents');
    const elLabels = document.querySelector('.menu-labels');
    const adminGroupTitle = document.querySelector('.admin-group');
    
    if (isLoggedIn) {
        // Журнал неисправностей - всем
        if (elIncidents) elIncidents.style.display = 'flex';
        
        // Наклейки - админ, модератор, кладовщик
        if (elLabels) {
            elLabels.style.display = (role === 'admin' || role === 'moderator' || role === 'storekeeper') ? 'flex' : 'none';
        }

        // Управление списаниями - админ, модератор, кладовщик
        if (elWriteoffs) {
            elWriteoffs.style.display = (role === 'admin' || role === 'moderator' || role === 'storekeeper') ? 'flex' : 'none';
        }

        // Справочники - админ, модератор
        if (elDirectories) {
            elDirectories.style.display = (role === 'admin' || role === 'moderator') ? 'flex' : 'none';
        }

        // Только для админа
        if (elUsers) elUsers.style.display = (role === 'admin') ? 'flex' : 'none';
        if (elMailing) elMailing.style.display = (role === 'admin') ? 'flex' : 'none';
        if (elBackup) elBackup.style.display = (role === 'admin') ? 'flex' : 'none';
        
        // Показываем заголовок админ-группы, если есть хоть один видимый пункт
        if (adminGroupTitle) {
            if (role === 'admin' || role === 'moderator' || role === 'storekeeper') {
                adminGroupTitle.style.display = 'block';
            } else {
                adminGroupTitle.style.display = 'none';
            }
        }
        
        // Вызываем обновление данных в дровере (если он открыт)
        if (typeof updateDrawerInfo === 'function') updateDrawerInfo();
        
    } else {
        // Если не залогинен - прячем все системные пункты
        const itemsToHide = document.querySelectorAll('.drawer-item:not([href="/"])');
        itemsToHide.forEach(el => el.style.display = 'none');
        if (adminGroupTitle) adminGroupTitle.style.display = 'none';
    }
}

function getToken() {
    return token;
}

// Запускаем проверку при загрузке
checkAuth();
