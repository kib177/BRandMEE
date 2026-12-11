// profile-ui.js – современное боковое меню (Side Drawer)

function injectMenu() {
  if (document.getElementById('menuToggle')) return;
  const headerInner = document.querySelector('.header-inner');
  if (!headerInner) return;

  // Создаем кнопку-бургер
  const menuBtn = document.createElement('button');
  menuBtn.className = 'btn-icon-menu';
  menuBtn.id = 'menuToggle';
  menuBtn.innerHTML = '☰';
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
      <a href="/admin/admin_writeoffs.html" class="drawer-item menu-writeoffs storekeeper-only" style="display:none;"><span class="icon">👑</span> Управление списаниями</a>
      <a href="/admin/users.html" class="drawer-item menu-users admin-only" style="display:none;"><span class="icon">👥</span> Пользователи</a>
      <a href="/admin/directories.html" class="drawer-item menu-directories" style="display:none;"><span class="icon">📚</span> Справочники</a>
      <a href="/admin/mailing.html" class="drawer-item menu-mailing admin-only" style="display:none;"><span class="icon">📧</span> Рассылка</a>
      <a href="/admin/backup.html" class="drawer-item menu-backup admin-only" style="display:none;"><span class="icon">💾</span> Резервная копия</a>
    </div>

    <div class="drawer-footer">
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
  // ... (Код модалки профиля остается без изменений, скопируйте его из старого файла) ...
  // Для краткости я его пропустил, но он должен быть здесь!
  // Если у вас старая модалка работала, просто скопируйте функцию openProfileModal из старого profile-ui.js в этот файл.
}
