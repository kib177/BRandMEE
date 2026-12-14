// profile-ui.js – современное боковое меню (Side Drawer)

function injectMenu() {
  if (document.getElementById('menuToggle')) return;
  const headerInner = document.querySelector('.header-inner');
  if (!headerInner) return;

  // Создаем кнопку-бургер
  const menuBtn = document.createElement('button');
  menuBtn.className = 'btn-icon-menu';
  menuBtn.id = 'menuToggle';
  menuBtn.innerHTML = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="3" y1="6" x2="21" y2="6"></line>
        <line x1="3" y1="12" x2="21" y2="12"></line>
        <line x1="3" y1="18" x2="21" y2="18"></line>
    </svg>
`;
  headerInner.appendChild(menuBtn);

  // Создаем затемнение и саму панель
  const overlay = document.createElement('div');
  overlay.className = 'drawer-overlay';
  overlay.id = 'drawerOverlay';

  const drawer = document.createElement('div');
  drawer.className = 'side-drawer';
  drawer.id = 'sideDrawer';

  drawer.innerHTML = `
    <div class="drawer-header">
      <div class="user-info">
        <div class="user-avatar" id="drawerAvatar">👤</div>
        <div class="user-details">
          <h4 id="drawerUserName">Гость</h4>
          <p id="drawerUserRole">Не авторизован</p>
        </div>
      </div>
      <button class="btn-close-drawer" id="btnCloseDrawer">✕</button>
    </div>

    <div class="drawer-content">
      <div class="drawer-group-title">Склад</div>
      <a href="/" class="drawer-item"><span class="icon">📦</span> Главная</a>
      <a href="/incidents.html" class="drawer-item menu-incidents"><span class="icon">🔧</span> Журнал неисправностей</a>
      <a href="/labels.html" class="drawer-item menu-labels"><span class="icon">🏷️</span> Генератор наклеек</a>
      
      <div class="drawer-group-title">Документы</div>
      <a href="/service-requests.html" class="drawer-item"><span class="icon">📝</span> Докладные записки</a>
      <a href="/reports_writeoffs.html" class="drawer-item"><span class="icon">📊</span> Отчет по списаниям</a>
      
      <div class="drawer-group-title admin-group" style="display:none;">Администрирование</div>
      <a href="/admin/admin_writeoffs.html" class="drawer-item menu-writeoffs storekeeper-only" style="display:none;"><span class="icon">✍</span> Управление списаниями</a>
      <a href="/admin/users.html" class="drawer-item menu-users admin-only" style="display:none;"><span class="icon">👥</span> Пользователи</a>
      <a href="/admin/directories.html" class="drawer-item menu-directories" style="display:none;"><span class="icon">📚</span> Справочники</a>
      <a href="/admin/mailing.html" class="drawer-item menu-mailing admin-only" style="display:none;"><span class="icon">📧</span> Рассылка</a>
      <a href="/admin/backup.html" class="drawer-item menu-backup admin-only" style="display:none;"><span class="icon">💾</span> Резервная копия</a>
    </div>

    <div class="drawer-footer">
    <a href="/profile.html" class="drawer-item"><span class="icon">👤</span> Личный кабинет</a>
      <button class="drawer-item" id="drawerProfileBtn"><span class="icon">⚙️</span> Настройки профиля</button>
      <button class="btn-logout-drawer" id="drawerLogoutBtn" style="display:none;">Выйти из системы</button>
    </div>
  `;

  document.body.appendChild(overlay);
  document.body.appendChild(drawer);

  // Открытие / Закрытие
  const openDrawer = () => {
    drawer.classList.add('active');
    overlay.classList.add('active');
    updateDrawerInfo();
  };

  const closeDrawer = () => {
    drawer.classList.remove('active');
    overlay.classList.remove('active');
  };

  menuBtn.addEventListener('click', openDrawer);
  document.getElementById('btnCloseDrawer').addEventListener('click', closeDrawer);
  overlay.addEventListener('click', closeDrawer);

  // Кнопка профиля
  document.getElementById('drawerProfileBtn').addEventListener('click', () => {
    closeDrawer();
    openProfileModal();
  });

  // Кнопка выхода
  document.getElementById('drawerLogoutBtn').addEventListener('click', () => {
    logout(); // Функция из auth.js
  });

  // Обновляем видимость пунктов при загрузке
  if (typeof updateMenuVisibility === 'function') {
    const isLoggedIn = typeof currentUser !== 'undefined' && currentUser !== null;
    updateMenuVisibility(isLoggedIn, isLoggedIn ? currentUser.role : null);
  }
}

// Обновление данных пользователя в шапке меню
function updateDrawerInfo() {
  if (typeof currentUser === 'undefined' || !currentUser) return;
  
  const nameEl = document.getElementById('drawerUserName');
  const roleEl = document.getElementById('drawerUserRole');
  const avatarEl = document.getElementById('drawerAvatar');
  const logoutBtn = document.getElementById('drawerLogoutBtn');

  if (nameEl) nameEl.textContent = currentUser.display_name || currentUser.username;
  if (roleEl) roleEl.textContent = currentUser.role;
  if (avatarEl) avatarEl.textContent = (currentUser.display_name || currentUser.username).charAt(0).toUpperCase();
  if (logoutBtn) logoutBtn.style.display = 'block';
}

function openProfileModal() {
  const old = document.getElementById('profileModalOverlay');
  if (old) old.remove();

  const overlay = document.createElement('div');
  overlay.id = 'profileModalOverlay';
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="max-width: 450px; position: relative;">
      <button class="btn-icon-info" id="closeProfileModal" style="position:absolute; top:10px; right:10px;">✕</button>
      <h2>Настройки профиля</h2>
      <form id="profileForm">
        <div class="form-group">
          <label>Новый логин (оставьте пустым, чтобы не менять)</label>
          <input type="text" id="newUsername" autocomplete="off">
        </div>
        <div class="form-group">
          <label>Email</label>
          <input type="email" id="newEmail">
        </div>
        <div class="form-group">
          <label>Текущий пароль *</label>
          <input type="password" id="currentPassword" required autocomplete="off">
        </div>
        <div class="form-group">
          <label>Новый пароль (оставьте пустым, чтобы не менять)</label>
          <input type="password" id="newPassword" autocomplete="off">
        </div>
        <div class="form-group">
          <label>Подтверждение нового пароля</label>
          <input type="password" id="newPasswordConfirm" autocomplete="off">
        </div>
        <div class="form-error" id="profileError" style="display:none;"></div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Сохранить</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);

  // Предзаполняем email из currentUser (если доступен)
  if (typeof currentUser !== 'undefined' && currentUser && currentUser.email) {
    overlay.querySelector('#newEmail').value = currentUser.email;
  }

  // Закрытие по крестику или клику вне модалки
  overlay.querySelector('#closeProfileModal').addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  // Отправка формы
  overlay.querySelector('#profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword     = overlay.querySelector('#currentPassword').value;
    const newUsername         = overlay.querySelector('#newUsername').value.trim();
    const newPassword         = overlay.querySelector('#newPassword').value;
    const newPasswordConfirm  = overlay.querySelector('#newPasswordConfirm').value;
    const newEmail            = overlay.querySelector('#newEmail').value.trim();

    const errEl = overlay.querySelector('#profileError');
    errEl.style.display = 'none';

    // Проверка совпадения паролей
    if (newPassword || newPasswordConfirm) {
        if (newPassword !== newPasswordConfirm) {
            errEl.textContent = 'Пароли не совпадают';
            errEl.style.display = 'block';
            return;
        }
        if (newPassword.length < 4) {
            errEl.textContent = 'Новый пароль слишком короткий';
            errEl.style.display = 'block';
            return;
        }
    }

    try {
      const res = await fetch('/api/auth/update-profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          currentPassword,
          newUsername: newUsername || undefined,
          newPassword: newPassword || undefined,
          newEmail: newEmail || undefined
        })
      });
      const data = await res.json();
      
      if (!res.ok) {
        errEl.textContent = data.error || 'Ошибка';
        errEl.style.display = 'block';
        return;
      }
      
      if (data.user) {
        if (typeof currentUser !== 'undefined' && currentUser) {
          currentUser.username = data.user.username;
          currentUser.email = data.user.email;
          currentUser.display_name = data.user.display_name;
        }
        if (typeof updateAuthUI === 'function') updateAuthUI();
      }
      overlay.remove();
      
      // Используем наше красивое уведомление вместо alert
      if (typeof showToast === 'function') {
        showToast('Профиль успешно обновлён', 'success');
      } else {
        alert('Профиль обновлён');
      }
      
    } catch (err) {
      errEl.textContent = 'Ошибка сети';
      errEl.style.display = 'block';
    }
  });
}
