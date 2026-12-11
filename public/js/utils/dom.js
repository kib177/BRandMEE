const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function formatQty(num) {
    return num.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function parseDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return NaN;
    const parts = dateStr.split('.');
    if (parts.length === 3) {
        const d = new Date(+parts[2], +parts[1] - 1, +parts[0]).getTime();
        return isNaN(d) ? NaN : d;
    }
    return NaN;
}

function showToast(message, type = 'success') {
    let container = document.getElementById('toastContainer');
    // Если контейнера нет на странице — создаем его автоматически
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 2900);
}

/**
 * Загружает внешний JavaScript-файл, если он ещё не был загружен.
 * @param {string} src - путь к скрипту (например, '/js/library/xlsx.full.min.js')
 * @returns {Promise<void>}
 */
const scriptCache = {};
function loadScript(src) {
    if (scriptCache[src]) return scriptCache[src];
    
    scriptCache[src] = new Promise((resolve, reject) => {
        // Если скрипт уже есть в DOM, просто резолвим
        if (document.querySelector(`script[src="${src}"]`)) {
            return resolve();
        }
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(new Error(`Не удалось загрузить скрипт: ${src}`));
        document.head.appendChild(script);
    });
    
    return scriptCache[src];
}

function debounce(fn, delay) {
    let timer;
    return function(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

/**
 * Добавляет историю поиска к инпуту.
 * @param {string} inputId - ID элемента input
 */
function initSearchHistory(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;

    const listId = `${inputId}-history`;
    let datalist = document.getElementById(listId);
    
    // Создаем datalist, если его еще нет
    if (!datalist) {
        datalist = document.createElement('datalist');
        datalist.id = listId;
        document.body.appendChild(datalist);
        input.setAttribute('list', listId);
    }

    // Уникальный ключ для хранения в localStorage
    const storageKey = `search_history_${inputId}`;

    // Обновляем список в datalist
    function updateHistoryUI() {
        const history = JSON.parse(localStorage.getItem(storageKey) || '[]');
        datalist.innerHTML = history.map(item => `<option value="${escapeHtml(item)}"></option>`).join('');
    }

    // Инициализация при загрузке
    updateHistoryUI();

    // Функция сохранения запроса
    const saveSearch = () => {
        const val = input.value.trim();
        if (!val || val.length < 4) return; // Игнорируем пустые и слишком короткие запросы

        let history = JSON.parse(localStorage.getItem(storageKey) || '[]');
        
        // Удаляем дубликат, если он уже есть (чтобы переместить наверх)
        history = history.filter(item => item.toLowerCase() !== val.toLowerCase());
        
        // Добавляем в начало
        history.unshift(val);
        
        // Оставляем только последние 7 записей
        if (history.length > 7) history = history.slice(0, 7);

        localStorage.setItem(storageKey, JSON.stringify(history));
        updateHistoryUI();
    };

    // Оборачиваем сохранение в debounce на 2000 мс (2 секунды)
    // Функция debounce уже есть в этом файле dom.js
    const debouncedSave = debounce(saveSearch, 3000);

    // 1. Сохраняем через 2 секунды после того, как пользователь перестал печатать
    input.addEventListener('input', debouncedSave);
    
    // 2. Оставляем моментальное сохранение по нажатию на Enter (для удобства)
    input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') saveSearch();
    });
}

// Универсальный обработчик: закрытие модалок при клике на фон
document.addEventListener('click', (e) => {
    // Проверяем, что кликнули именно по фону (overlay), а не по содержимому модалки
    if (e.target.classList.contains('modal-overlay')) {
        
        // Сканер нельзя просто скрыть — его нужно корректно остановить
        if (e.target.id === 'scannerModalOverlay') {
            if (typeof stopScanner === 'function') {
                stopScanner();
            } else {
                e.target.classList.add('hidden');
            }
            return;
        }

        // Модалку профиля убираем из DOM (она создается динамически)
        if (e.target.id === 'profileModalOverlay') {
            e.target.remove();
            return;
        }

        // Остальные модалки просто скрываем классом
        e.target.classList.add('hidden');
    }
});
