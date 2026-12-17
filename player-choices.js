// Manual playback choices. Keep each provider's own resolution and playback logic.
(function () {
    'use strict';
    var L = window.Lampa;
    if (!L || window.lampaPlayerChoices) return;
    var current, pending, generation = 0;
    var style = document.createElement('style');
    style.textContent = '.player-panel__line-one{position:relative}.lg-player-choices{position:absolute;left:50%;transform:translateX(-50%);color:white;background:#202833;border:0;border-radius:1em;padding:.18em .8em;font:inherit;cursor:pointer;white-space:nowrap}.lg-player-choices:before{content:"●";color:#53afff;margin-right:.4em}';
    document.head.appendChild(style);

    function playable(d) {
        return d && d.video && !d.pisi_dir && !d.pisi_folder && !d.pisi_folder_new && !d.pisi_model;
    }
    function name(d) { return String(d.name || d.title || '').trim(); }
    function label(d) {
        return name(d).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') || 'Видео';
    }
    function context(data) {
        var page = L.Activity.active();
        if (!page || !/^(sisi|pisi)_/.test(page.component)) return null;
        var view = page.activity && page.activity.component;
        if (!view || !view.render) return null;
        var root = view.render(true);
        if (root.jquery) root = root[0];
        var nodes = Array.from(root.querySelectorAll('.card')).filter(function (el) {return playable(el.card_data);});
        var matches = nodes.filter(function (el) { return name(el.card_data) === String(data.title || '').trim(); });
        var selected = matches.find(function (el) {return el.classList.contains('focus');}) || (matches.length === 1 && matches[0]);
        if (!selected) return null;
        return {page:page,view:view,list:nodes.map(function (el) {return el.card_data;}),index:nodes.indexOf(selected),nodes:nodes};
    }
    function sameSession(ctx) {
        return current === ctx && L.Player.opened() && L.Activity.active().activity === ctx.page.activity;
    }
    function nextIndex(ctx) {
        var item = ctx.list[ctx.index];
        for (var i=ctx.index+1; i<ctx.list.length; i++) {
            if (playable(ctx.list[i]) && ctx.list[i].video !== item.video) return i;
        }
        return -1;
    }
    function start(ctx,index) {
        var item = ctx.list[index];
        var node = ctx.nodes && ctx.nodes[index];
        var enter;
        if (node && document.body.contains(node) && node.card_data.video === item.video) {
            // Lampa cards listen with addEventListener, including on webOS.
            enter = function () { node.dispatchEvent(new CustomEvent('hover:enter', {bubbles:true})); };
        } else if (typeof ctx.view.cardRender === 'function') {
            var card = {render:function () {return null;},onFocus:function () {}};
            ctx.view.cardRender(ctx.page,item,card);
            enter = card.onEnter;
        }
        if (typeof enter !== 'function' || !sameSession(ctx)) return resume('Ролик недоступен');
        L.Player.close();
        if (L.Player.opened()) return;
        pending = Object.assign({},ctx,{index:index});
        enter();
    }
    function resume(message) {
        if (!L.Player.opened()) return;
        L.Controller.toggle('player');
        if (message) L.Noty.show(message);
    }
    function request(ctx,params,related) {
        var token = ++generation;
        resume('Загрузка списка…');
        var timer = setTimeout(function () { finish(); },15000);
        function finish(data) {
            clearTimeout(timer);
            if (token !== generation || !sameSession(ctx) || L.Select.opened()) return;
            generation++;
            var seen = new Set([ctx.list[ctx.index].video]);
            var list = (data && data.results || []).filter(function (item) {
                if (!playable(item) || seen.has(item.video)) return false;
                seen.add(item.video);
                return true;
            });
            if (!list.length) return resume(related ? 'Похожие ролики не найдены' : 'Больше роликов нет');
            var result = {page:ctx.page,view:ctx.view,list:list,index:0,params:params,related:related};
            if (!related) {
                current = result;
                return start(result,0);
            }
            L.Select.show({
                title:'Похожие ролики',
                items:list.map(function (item,i) {return {title:label(item),index:i};}),
                onBack:function () {resume();},
                onSelect:function (choice) {
                    if (!sameSession(ctx)) return;
                    current = result;
                    start(result,choice.index);
                }
            });
        }
        try { ctx.view.nextPageReuest(params,finish,function () {finish();}); }
        catch (error) { finish(); }
    }
    function choices() {
        if (!L.Player.opened() || L.Select.opened()) return;
        generation++;
        var ctx = current;
        var items = [];
        var playlist = L.PlayerPlaylist;
        if (ctx && sameSession(ctx)) {
            var item = ctx.list[ctx.index];
            var i = nextIndex(ctx);
            if (i >= 0) items.push({title:'Следующий по списку',subtitle:label(ctx.list[i]),action:function () { start(ctx,i); }});
            else if (ctx.view.nextPageReuest && !ctx.related && !ctx.page.channelQuery &&
                !/^(bookmarks|history|__local_bookmarks__)$/.test(ctx.page.sourceKey || ctx.page.url)) {
                items.push({title:'Следующий по списку',action:function () {
                    var params = ctx.params || ctx.page;
                    request(ctx,Object.assign({},params,{page:(Number(params.page)||1)+1}),false);
                }});
            }
            var rel = window.PisiRelated;
            if (/^pisi_view_/.test(ctx.page.component) && rel && rel.mods && rel.mods[item.source] &&
                typeof rel.mods[item.source].related === 'function' && /^https?:/.test(item.video)) {
                items.push({title:'Похожие ролики',action:function () {
                    request(ctx,{page:1,pisi_rel:{mode:'related',src:item.source,url:item.video}},true);
                }});
            } else if (/^sisi_view_/.test(ctx.page.component) && item.related && ctx.view.nextPageReuest) {
                items.push({title:'Похожие ролики',action:function () {
                    request(ctx,{page:1,url:item.video+(item.video.indexOf('?')<0?'?':'&')+'related=true'},true);
                }});
            } else if (playlist && playlist.get().some(function (x) {return x.video && x.video!==item.video;})) {
                items.push({title:'Похожие ролики',action:function () {resume();playlist.show();}});
            }
        } else if (playlist && playlist.get().length > 1) {
            if (playlist.canNext()) items.push({title:'Следующий по списку',action:function () {resume();playlist.next();}});
            items.push({title:'Список воспроизведения',action:function () {resume();playlist.show();}});
        }
        if (!items.length) return L.Noty.show('Для этого видео нет списка или рекомендаций');
        L.Select.show({title:'Что смотреть дальше',items:items,onBack:function () {resume();},onSelect:function (choice) {choice.action();}});
    }
    function ready(data) {
        generation++;
        current = pending && name(pending.list[pending.index]) === String(data.title || '').trim() &&
            L.Activity.active().activity === pending.page.activity ? pending : context(data);
        pending = null;
        setTimeout(function () {
            var line = document.querySelector('.player .player-panel__line-one');
            if (!line) return;
            var old = line.querySelector('.lg-player-choices');
            if (old) old.remove();
            if (!current && (!L.PlayerPlaylist || L.PlayerPlaylist.get().length < 2)) return;
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'lg-player-choices';
            button.textContent = 'Что дальше';
            button.onclick = function (e) {e.stopPropagation();choices();};
            line.appendChild(button);
        },300);
    }
    L.Player.listener.follow('start',ready);
    L.Player.listener.follow('destroy',function () {generation++;current=null;pending=null;});
    window.addEventListener('keydown',function (e) {
        if (e.keyCode !== 406 && e.key !== 'ColorF3Blue') return;
        if (!L.Player.opened() || L.Select.opened() || !/^player/.test(L.Controller.enabled().name)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) choices();
    },true);
    if (L.Player.opened()) ready(L.Player.playdata() || {});
    window.lampaPlayerChoices = true;
}());
