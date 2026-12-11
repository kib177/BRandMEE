// layout.js – подгрузка общей шапки
(async function loadLayout() {
    try {
        const res = await fetch('/partials/header.html');
        if (!res.ok) throw new Error('Не удалось загрузить шапку');
        const html = await res.text();

        const temp = document.createElement('div');
        temp.innerHTML = html;
        const header = temp.firstElementChild;
        
        // Ищем наш "скелетон" (заглушку)
        const placeholder = document.getElementById('header-placeholder');
        
        if (placeholder) {
            // Если заглушка есть — заменяем её на настоящую шапку
            placeholder.replaceWith(header);
        } else {
            // Если нет (на всякий случай) — просто вставляем в начало
            document.body.prepend(header);
        }

        // Вызываем функции, которые зависят от шапки
        if (typeof updateAuthUI === 'function') updateAuthUI();
        if (typeof injectMenu === 'function') injectMenu();
        if (typeof updateDate === 'function') updateDate();
    } catch (e) {
        console.warn('Не удалось загрузить общую шапку:', e);
        // Если шапка не загрузилась, оставляем заглушку (чтобы не было белого экрана)
    } finally {
                // (даже если шапка не загрузилась, чтобы сайт не остался белым экраном)
        document.body.classList.add('app-ready');
    }
})();
