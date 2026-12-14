// Restore the last confirmed site in each Lampa menu on this device.
(function () {
    'use strict';
    if (window.lampaRememberSites) return;
    window.lampaRememberSites = true;
    var pending = '';
    var expires = 0;

    function rememberMenu(action) {
        pending = /^(sisi|xsena|pisi)$/.test(action) ? action : '';
        expires = Date.now() + 90000;
    }
    function fromTarget(event) {
        var item = event.target.closest && event.target.closest('.menu__item');
        if (item) rememberMenu(item.getAttribute('data-action'));
    }
    function normalize(value) {
        return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }
    function restore(event) {
        var menu = event.active;
        if (!menu || !event.html || !Array.isArray(menu.items)) return;
        var title = normalize(menu.title);
        if (!/^(сайты|выбор сайта|выберите сайт|sites|xsena(?:\.red)?|клубничка(?: 18\+)?)$/.test(title)) return;
        var focused = document.querySelector('.menu__item.focus');
        var action = pending && Date.now() < expires ? pending : focused && focused.getAttribute('data-action');
        if (!/^(sisi|xsena|pisi)$/.test(action)) return;
        pending = '';
        var key = 'lampa.lastSite.' + action;
        var saved;
        try { saved = localStorage.getItem(key); } catch (ignore) { return; }
        var items = menu.items.filter(function (item) { return !item.hide && !item.separator; });
        var rows = window.jQuery(event.html).find('.selectbox-item');
        if (rows.length !== items.length) return;
        var match = -1;
        rows.each(function (index) {
            var label = normalize(items[index].title);
            if (!label || items[index].noenter) return;
            if (saved === label) match = index;
            window.jQuery(this).off('hover:enter.lastSite').on('hover:enter.lastSite', function () {
                try { localStorage.setItem(key, label); } catch (ignore) {}
            });
        });
        if (match >= 0) rows.removeClass('selected').eq(match).addClass('selected');
    }

    function install() {
        if (!window.Lampa || !Lampa.Select || !Lampa.Select.listener || !window.jQuery) {
            setTimeout(install, 300);
            return;
        }
        Lampa.Listener.follow('menu', function (event) {
            if (event.type === 'action') rememberMenu(event.action);
        });
        document.addEventListener('click', fromTarget, true);
        document.addEventListener('hover:enter', fromTarget, true);
        document.addEventListener('keydown', function (event) {
            if (event.keyCode === 13) {
                var focused = document.querySelector('.menu__item.focus');
                if (focused) rememberMenu(focused.getAttribute('data-action'));
            }
        }, true);
        Lampa.Select.listener.follow('fullshow', restore);
    }
    install();
}());
