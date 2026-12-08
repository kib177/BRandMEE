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
