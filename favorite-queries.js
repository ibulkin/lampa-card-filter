// Explicit, paired favorites for Lampa search fields.
(function () {
    'use strict';
    if (window.lampaFavoriteQueries) return;
    var L = window.Lampa;
    if (!L || !L.Input || !L.Select) return;
    // Lampa displays the input at layer 120 and the selection menu at 55.
    var layer = document.createElement('style');
    layer.id = 'query-menu-layer';
    layer.textContent = 'body.keyboard-input--visible.selectbox--open .selectbox{z-index:150!important}';
    document.head.appendChild(layer);
    var key = 'favorite_queries_records_v1';
    var editors = new WeakMap();
    var original = L.Input.edit;
    var searching = /поиск|найти|запрос|искать|пошук|знайти|search|find|חיפוש/i;
    var sensitive = /парол|password|токен|token|pin\b|api.key|ключ|логин|авторизац/i;
    var busy = false;
    var sync;
    function records() {
        var rows = JSON.parse(localStorage.getItem(key) || '[]');
        if (!Array.isArray(rows)) throw Error();
        return rows;
    }
    function read() {
        return records().filter(function (row) { return !row.deleted; })
            .sort(function (a,b) { return b.time - a.time; })
            .map(function (row) { return row.text; });
    }
    function merge(changes) {
        var rows = records();
        var changed = false;
        changes.forEach(function (next) {
            if (!next || typeof next.text !== 'string' || !next.text || next.text.length > 300 ||
                /<|&#?\w+;/.test(next.text) || !Number.isSafeInteger(next.time) || typeof next.deleted !== 'boolean') return;
            var i = rows.findIndex(function (row) { return row.text === next.text; });
            if (i >= 0 && (rows[i].time > next.time || (rows[i].time === next.time && (!next.deleted || rows[i].deleted)))) return;
            if (i < 0) rows.push(next);
            else rows[i] = next;
            changed = true;
        });
        if (changed) {
            localStorage.setItem(key, JSON.stringify(rows));
            document.querySelectorAll('.favorite-queries-button').forEach(updateLabel);
        }
    }
    function escapeText(value) {
        return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function visible(node) {
        return node && node.getClientRects().length && node.offsetWidth && node.offsetHeight;
    }
    function editor(root) {
        var meta = editors.get(root);
        var title = root.querySelector('.settings-input__title');
        var label = title ? title.textContent : '';
        if (meta && meta.blocked || sensitive.test(label)) return;
        if (root.matches('.settings-input') && !searching.test(label) && !(meta && meta.search)) return;
        var field = root.matches('input') ? root : root.querySelector('input[type=text],input[type=search],textarea');
        if (visible(field) && !field.disabled && !field.readOnly) {
            return {
                get: function () { return field.value; },
                put: function (text) {
                    if (field.maxLength >= 0 && text.length > field.maxLength) throw Error();
                    field.value = text;
                    field.dispatchEvent(new Event('input', {bubbles:true}));
                },
                focus: function () { field.focus(); }
            };
        }
        var instances = window.SimpleKeyboardInstances || {};
        var keyboard = Object.keys(instances).map(function (id) { return instances[id]; }).find(function (k) {
            return k.keyboardDOM && root.contains(k.keyboardDOM) && visible(k.keyboardDOM);
        });
        if (!keyboard) return;
        return {
            get: function () { return keyboard.getInput(); },
            put: function (text) {
                keyboard.setInput(text);
                if (keyboard.setCaretPosition) keyboard.setCaretPosition(text.length, text.length);
                keyboard.options.onChange(text);
            }
        };
    }
    function change(text, remove) {
        if (text.length > 300 || /<|&#?\w+;/.test(text)) {
            L.Noty.show('Допустимо до 300 символов без разметки');
            return;
        }
        try {
            var old = records().find(function (row) { return row.text === text; });
            if (old && old.deleted === remove) {
                L.Noty.show(remove ? 'Запрос уже удалён' : 'Запрос уже в избранном');
                return;
            }
            var entry = {text:text, time:Math.max(Date.now(), old ? old.time + 1 : 0), deleted:remove};
            merge([entry]);
            if (sync) sync([entry]);
            L.Noty.show(remove ? 'Запрос удалён' : 'Запрос сохранён');
        } catch (error) { L.Noty.show('Не удалось изменить избранное'); }
    }
    function menu(root) {
        if (busy || !visible(root)) return;
        var target = editor(root);
        if (!target) return;
        var previous = L.Controller.enabled().name;
        var meta = editors.get(root);
        var keyboard = meta && meta.keyboard;
        var value = target.get().trim();
        var list;
        try { list = read(); } catch (error) { return L.Noty.show('Избранные запросы недоступны'); }
        busy = true;
        function back() {
            busy = false;
            if (!visible(root)) return;
            function resume() {
                if (!visible(root) || busy || L.Select.opened()) return;
                if (keyboard && typeof keyboard.toggle === 'function') keyboard.toggle();
                else L.Controller.toggle(previous);
                if (target.focus) target.focus();
            }
            setTimeout(resume, 80);
            setTimeout(function () {
                if (keyboard && visible(root) && !busy && !L.Select.opened() &&
                    L.Controller.enabled().name === 'content') resume();
            }, 450);
        }
        function show(remove) {
            var items = list.map(function (text) {
                return {title:escapeText(text), query:text};
            });
            if (!remove && value && list.indexOf(value) < 0) {
                items.unshift({title:'★ Сохранить запрос', subtitle:escapeText(value), save:true});
            }
            if (!remove && list.length) items.push({title:'Удалить из избранного…', manage:true});
            if (!items.length) {
                items.push({title:'Пока нет сохранённых запросов', subtitle:'Введите текст и нажмите красную кнопку', empty:true});
            }
            L.Select.show({
                title:remove ? 'Какой запрос удалить?' : 'Избранные запросы',
                items:items,
                onBack:function () { if (remove) show(false); else back(); },
                onSelect:function (item) {
                    if (item.empty) return back();
                    if (item.manage) return show(true);
                    if (item.save || remove) {
                        change(remove ? item.query : value, remove);
                        return back();
                    }
                    try {
                        if (!visible(root) || /<|&#?\w+;/.test(item.query)) throw Error();
                        target.put(item.query);
                    } catch (error) { L.Noty.show('Не удалось вставить запрос'); }
                    back();
                }
            });
        }
        if (root.contains(document.activeElement)) document.activeElement.blur();
        setTimeout(function () {
            if (!visible(root)) { busy = false; return; }
            try { show(false); } catch (error) { back(); }
        }, 100);
    }
    L.Input.edit = function (params) {
        var result = original.apply(this, arguments);
        var roots = document.querySelectorAll('.settings-input');
        var root = roots[roots.length - 1];
        if (root && params) editors.set(root, {keyboard:result, blocked:!!params.password || sensitive.test(params.title), search:searching.test(params.title) || params.layout === 'search'});
        return result;
    };
    var selector = '.settings-input, .search__body, .search-box, input[type=search], input[role=searchbox]:not([type=password])';
    function updateLabel(button) {
        try { button.textContent = '★ Избранные запросы (' + read().length + ')'; }
        catch (error) { button.textContent = '★ Избранные запросы'; }
    }
    function attach(root) {
        if (root.matches('input')) {
            if (root.closest('.search__body,.settings-input,.search-box') || root.nextElementSibling && root.nextElementSibling.classList.contains('favorite-queries-button')) return;
        }
        var panel = root.matches('input') ? root.parentNode : root.querySelector('.settings-input__content, .search__keypad, .search-box__keypad');
        if (!panel || panel.querySelector('.favorite-queries-button')) return;
        if (root.matches('.settings-input') && !editor(root)) return;
        var button = document.createElement('button');
        button.className = 'favorite-queries-button';
        button.type = 'button';
        updateLabel(button);
        button.style.cssText = 'display:block;margin:.4em auto;padding:.4em .85em;border:0;border-radius:1em;background:#34373c;color:white;font:inherit;font-size:1em;cursor:pointer;pointer-events:auto;position:relative;z-index:2';
        function activate(event) {
            event.preventDefault();
            event.stopPropagation();
            menu(root);
        }
        button.addEventListener('mousedown', activate);
        button.addEventListener('click', activate);
        window.jQuery(button).on('hover:enter', activate);
        if (root.matches('input')) panel.insertBefore(button, root.nextSibling);
        else panel.appendChild(button);
    }
    new MutationObserver(function (changes) {
        changes.forEach(function (change) {
            Array.prototype.forEach.call(change.addedNodes, function (node) {
                if (node.nodeType !== 1 || node.classList.contains('favorite-queries-button')) return;
                if (node.matches(selector)) attach(node);
                else if (node.matches('.simple-keyboard-input,.simple-keyboard,.settings-input__title')) {
                    var root = node.closest(selector);
                    if (root) attach(root);
                } else if (node.firstElementChild) node.querySelectorAll(selector).forEach(attach);
            });
        });
    }).observe(document.body, {childList:true, subtree:true});
    document.querySelectorAll(selector).forEach(attach);
    window.addEventListener('keydown', function (event) {
        if (event.keyCode !== 403 && event.key !== 'ColorF0Red') return;
        if (busy || L.Select.opened()) return;
        var roots = document.querySelectorAll(selector);
        for (var i = roots.length - 1; i >= 0; i--) {
            if (!visible(roots[i])) continue;
            var target = editor(roots[i]);
            if (!target) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.repeat) return;
            var text = target.get().trim();
            if (text) change(text, false);
            else menu(roots[i]);
            return;
        }
    }, true);
    async function connect(pair) {
        var encoder = new TextEncoder();
        var decoder = new TextDecoder();
        var raw = Uint8Array.from(atob(pair), function (c) { return c.charCodeAt(0); });
        var aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt','decrypt']);
        var hash = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
        var topic = 'https://ntfy.sh/lq-' + Array.from(hash.slice(0, 20), function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
        var sender = btoa(String.fromCharCode.apply(null, crypto.getRandomValues(new Uint8Array(12))));
        var stream, lastAnswer = 0;
        var queue = Promise.resolve();
        async function post(rows) {
            var bytes = encoder.encode(JSON.stringify({sender:sender, rows:rows, at:Date.now()}));
            if (bytes.length > 2800 && rows.length > 1) {
                var half = Math.floor(rows.length / 2);
                await post(rows.slice(0, half));
                await post(rows.slice(half));
                return;
            }
            var iv = crypto.getRandomValues(new Uint8Array(12));
            var data = await crypto.subtle.encrypt({name:'AES-GCM',iv:iv}, aes, bytes);
            var body = btoa(String.fromCharCode.apply(null, iv) + String.fromCharCode.apply(null, new Uint8Array(data)));
            var response = await fetch(topic, {method:'POST', body:body, credentials:'omit'});
            if (!response.ok) throw Error('relay');
        }
        function send(rows, notify) {
            queue = queue.then(function () { return post(rows); }).catch(function () {
                if (notify) L.Noty.show('Сохранено на ТВ. Синхронизация отложена');
            });
        }
        sync = function (rows) { send(rows, true); };
        async function receive(event) {
            var encoded = JSON.parse(event.data).message;
            if (typeof encoded !== 'string' || encoded.length > 4096) return;
            var packet = Uint8Array.from(atob(encoded), function (c) { return c.charCodeAt(0); });
            var data = await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.slice(0,12)}, aes, packet.slice(12));
            var message = JSON.parse(decoder.decode(data));
            if (message.sender === sender) return;
            if (Array.isArray(message.rows)) merge(message.rows);
            else if (message.rows === null && Math.abs(Date.now()-message.at) < 30000 && Date.now()-lastAnswer > 5000) {
                lastAnswer = Date.now();
                var rows = records();
                if (rows.length) send(rows);
            }
        }
        function start() {
            if (stream) stream.close();
            if (document.hidden) return;
            stream = new EventSource(topic + '/sse?since=all');
            stream.onmessage = function (event) { receive(event).catch(function () {}); };
            var lastOpen = 0;
            stream.onopen = function () {
                if (Date.now() - lastOpen < 2000) return;
                lastOpen = Date.now();
                send(null);
                var rows = records();
                if (rows.length) send(rows);
            };
        }
        document.addEventListener('visibilitychange', start);
        window.addEventListener('online', start);
        start();
    }
    var pair = localStorage.getItem('favorite_queries_pair_v1');
    if (pair) connect(pair).catch(function () { L.Noty.show('Синхронизация запросов недоступна'); });
    window.lampaFavoriteQueries = true;
}());
