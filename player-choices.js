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
    function start(ctx,index,source) {
        if (!sameSession(source)) return;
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
        if (typeof enter !== 'function') return resume('Ролик недоступен');
        L.Player.close();
        if (L.Player.opened()) return;
        var seen = new Set(source.seen);
        seen.add(source.list[source.index].video);
        seen.add(item.video);
        pending = Object.assign({},ctx,{index:index,seen:seen});
        enter();
    }
    function resume(message) {
        if (!L.Player.opened()) return;
        L.Controller.toggle('player');
        if (message) L.Noty.show(message);
    }
    function recommendations(ctx) {
        var item = ctx.list[ctx.index];
        var rel = window.PisiRelated;
        if (!ctx.view.nextPageReuest) return;
        if (/^pisi_view_/.test(ctx.page.component) && rel && rel.mods && rel.mods[item.source] &&
            typeof rel.mods[item.source].related === 'function' && /^https?:/.test(item.video)) {
            return {page:1,pisi_rel:{mode:'related',src:item.source,url:item.video}};
        }
        if (/^sisi_view_/.test(ctx.page.component) && item.related) {
            return {page:1,url:item.video+(item.video.indexOf('?')<0?'?':'&')+'related=true'};
        }
    }
    function filtered(ctx,rows,automatic) {
        var seen = new Set(automatic ? ctx.seen : []);
        seen.add(ctx.list[ctx.index].video);
        return (Array.isArray(rows) ? rows : []).filter(function (item) {
            if (!playable(item) || seen.has(item.video)) return false;
            seen.add(item.video);
            return true;
        });
    }
    function request(ctx,params,done) {
        var token = ++generation;
        resume('Загрузка списка…');
        var timer = setTimeout(finish,6000);
        function finish(data) {
            clearTimeout(timer);
            if (token !== generation || !sameSession(ctx) || L.Select.opened()) return;
            generation++;
            done(data && data.results);
        }
        try { ctx.view.nextPageReuest(params,finish,function () {finish();}); }
        catch (error) { finish(); }
    }
    function nextOriginal(ctx) {
        var base = ctx.origin || ctx;
        for (var i=base.index+1; i<base.list.length; i++) {
            var row = base.list[i];
            if (playable(row) && row.video !== ctx.list[ctx.index].video && !ctx.seen.has(row.video)) {
                return start(base,i,ctx);
            }
        }
        var params = base.params || base.page;
        if (!base.view.nextPageReuest || base.page.channelQuery ||
            /^(bookmarks|history|__local_bookmarks__)$/.test(base.page.sourceKey || base.page.url)) {
            return resume('Больше роликов нет');
        }
        var page = Object.assign({},params,{page:(Number(params.page)||1)+1});
        request(ctx,page,function (rows) {
            var list = filtered(ctx,rows,true);
            if (!list.length) return resume('Больше роликов нет');
            start({page:ctx.page,view:ctx.view,list:list,params:page},0,ctx);
        });
    }
    function related(ctx,automatic) {
        var params = recommendations(ctx);
        var native = L.PlayerPlaylist ? L.PlayerPlaylist.get() : [];
        function choose(rows) {
            var list = filtered(ctx,rows,automatic);
            if (!list.length) list = filtered(ctx,native,automatic);
            if (!list.length) return automatic ? nextOriginal(ctx) : resume('Похожие ролики не найдены');
            var result = {page:ctx.page,view:ctx.view,list:list,origin:ctx.origin || ctx};
            if (automatic) return start(result,0,ctx);
            L.Select.show({
                title:'Похожие ролики',
                items:list.map(function (item,i) {return {title:label(item),index:i};}),
                onBack:function () {resume();},
                onSelect:function (choice) {start(result,choice.index,ctx);}
            });
        }
        if (params) request(ctx,params,choose);
        else choose([]);
    }
    function choices() {
        if (!L.Player.opened() || L.Select.opened()) return;
        generation++;
        var ctx = current;
        var items = [];
        var playlist = L.PlayerPlaylist;
        if (ctx && sameSession(ctx)) {
            var canRecommend = recommendations(ctx) || (playlist && playlist.get().some(playable));
            items.push({title:'Следующий ролик',subtitle:canRecommend ? 'Сначала похожие, затем по списку' : 'По списку',
                action:function () {related(ctx,true);}});
            if (canRecommend) items.push({title:'Похожие ролики',action:function () {related(ctx,false);}});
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
        if (current && !current.seen) current.seen = new Set([current.list[current.index].video]);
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
    var pressed = null;
    function blueKey(event) {
        if (event.keyCode !== 406 && event.key !== 'ColorF3Blue' && event.code !== 'ColorF3Blue') return;
        if (!L.Player.opened() || L.Select.opened() || !/^player/.test(L.Controller.enabled().name)) {
            pressed = null;
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.type === 'keydown') {
            if (!event.repeat && (!pressed || Date.now() - pressed.at > 5000)) {
                pressed = {at:Date.now(),token:generation};
            }
            return;
        }
        var down = pressed;
        pressed = null;
        if (!down || down.token !== generation) return;
        if (Date.now() - down.at >= 650) return choices();
        generation++;
        if (current && sameSession(current)) return related(current,true);
        if (L.PlayerPlaylist && L.PlayerPlaylist.canNext()) return L.PlayerPlaylist.next();
        resume('Следующего ролика нет');
    }
    window.addEventListener('keydown',blueKey,true);
    window.addEventListener('keyup',blueKey,true);
    window.addEventListener('blur',function () { pressed = null; });
    if (L.Player.opened()) ready(L.Player.playdata() || {});
    window.lampaPlayerChoices = true;
}());
