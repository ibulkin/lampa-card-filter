/* Label the pinned Filmix source without changing the original button or its priority hash. */
(function () {
    'use strict';
    if (window.filmixVersionIndependent) return;
    window.filmixVersionIndependent = true;
    var style = document.getElementById('filmix-priority-label') || document.createElement('style');
    style.id = 'filmix-priority-label';
    var button = '.full-start-new__buttons .filmix-pinned';
    style.textContent = button + '{width:auto!important;max-width:none!important;}' +
        button + ' > span{display:none!important;}' +
        button + '::after{content:"Filmix";display:inline-block;margin-left:.35em;color:inherit;font-weight:600;white-space:nowrap;}';
    if (!style.parentNode) document.head.appendChild(style);

    function isFilmix(node) {
        var subtitle = node.getAttribute('data-subtitle') || window.jQuery(node).data('subtitle');
        return /^filmix(?:\s+v?\d+(?:\.\d+)+(?:[-+][\w.-]+)?)?$/i.test(String(subtitle || '').trim());
    }
    var movies = new WeakMap();
    function canOpen(card) {
        return movies.has(card) && window.Lampa && Lampa.Component.get('online_fxapi');
    }
    function sourceIn(card) {
        var choices = card.querySelectorAll('.buttons--container .full-start__button:not(.hide)');
        for (var i = 0; i < choices.length; i++) {
            if (isFilmix(choices[i])) return choices[i];
        }
    }
    function update(row) {
        var card = row.closest('.full-start-new');
        if (!card) return;
        var custom = row.querySelector('.filmix-iphone-shortcut');
        var source = sourceIn(card);
        var pinned = row.querySelector('.button--priority');
        var matched = !!pinned && isFilmix(pinned);
        if (pinned && pinned.classList.contains('filmix-pinned') !== matched) {
            pinned.classList.toggle('filmix-pinned', matched);
        }
        if (matched || (!source && !canOpen(card))) {
            if (custom) custom.remove();
            return;
        }
        if (custom) return;
        var btn = document.createElement('div');
        btn.className = 'full-start__button selector filmix-iphone-shortcut';
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-label', 'Filmix');
        btn.style.cssText = 'width:auto!important;max-width:none!important;';
        btn.textContent = 'Filmix';
        var last = 0;
        window.jQuery(btn).on('click hover:enter', function (event) {
            event.preventDefault();
            event.stopPropagation();
            var current = sourceIn(card);
            if (Date.now() - last < 600) return;
            last = Date.now();
            if (current) window.jQuery(current).trigger('hover:enter');
            else if (canOpen(card)) {
                var movie = movies.get(card);
                var title = movie.title || movie.name || '';
                Lampa.Activity.push({
                    url: '', title: 'Filmix', component: 'online_fxapi',
                    search: title, search_one: title,
                    search_two: movie.original_title || movie.original_name || '',
                    movie: movie, page: 1
                });
            }
        });
        row.insertBefore(btn, row.firstChild);
    }
    function scan() {
        document.querySelectorAll('.full-start-new__buttons').forEach(update);
    }
    var selector = '.full-start-new__buttons, .full-start-new, .buttons--container, .full-start__button';
    new MutationObserver(function (changes) {
        var relevant = changes.some(function (change) {
            if (change.type === 'attributes' && change.target.classList.contains('filmix-iphone-shortcut')) return false;
            if (change.target.closest && change.target.closest('.buttons--container, .full-start-new__buttons')) return true;
            return Array.prototype.some.call(change.addedNodes, function (node) {
                return node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector));
            });
        });
        if (relevant) scan();
    }).observe(document.documentElement, {childList:true, subtree:true, attributes:true, attributeFilter:['data-subtitle','class']});
    if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('full', function (event) {
            if (event.type !== 'complite' || !event.data || !event.data.movie) return;
            var root = event.body && event.body[0];
            if (!root) return;
            root.querySelectorAll('.full-start-new').forEach(function (card) {
                movies.set(card, event.data.movie);
                var row = card.querySelector('.full-start-new__buttons');
                if (row) update(row);
            });
        });
    }
    scan();
}());
