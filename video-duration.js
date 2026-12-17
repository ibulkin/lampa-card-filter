// Lampa video runtimes. Never open a stream to measure a card.
(function () {
    'use strict';
    if (window.lampaVideoDuration) return;
    var L = window.Lampa;
    if (!L || !document.body) return;
    var cacheKey = 'video_duration_cache_v1';
    var cache = new Map();
    try { cache = new Map(JSON.parse(localStorage.getItem(cacheKey) || '[]')); } catch (ignore) {}
    var pending = new Set();
    var missing = new Set();
    var timer, working = false;
    var style = document.createElement('style');
    style.textContent = '.card__view .lg-video-duration{position:absolute;right:.35em;top:.35em;z-index:4;' +
        'padding:.24em .46em;border-radius:.34em;background:rgba(0,0,0,.84);color:#fff;font-size:.95em;' +
        'font-weight:600;font-variant-numeric:tabular-nums;line-height:1.15;white-space:nowrap;pointer-events:none}';
    document.head.appendChild(style);

    function pad(n) { return n < 10 ? '0' + n : String(n); }
    function clock(seconds) {
        var s = Math.round(seconds);
        if (!isFinite(s) || s <= 0 || s > 604800) return '';
        var hours = Math.floor(s / 3600);
        return (hours ? hours + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
    }
    function parseTime(value) {
        var text = String(value || '').trim().toLowerCase();
        var match = text.match(/^(?:full video\s*)?(?:(\d{1,3}):)?(\d{1,3}):([0-5]\d)$/);
        if (match && (!match[1] || +match[2] < 60)) return clock((+match[1] || 0)*3600 + +match[2]*60 + +match[3]);
        match = text.match(/^(?:(\d+)\s*(?:ч|h)\.?\s*)?(?:(\d+)\s*(?:мин|м|min|m)\.?\s*)?(?:(\d+)\s*(?:сек|с|sec|s)\.?)?$/);
        if (match) return clock((+match[1] || 0)*3600 + (+match[2] || 0)*60 + (+match[3] || 0));
        match = text.match(/^pt(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
        return match ? clock((+match[1] || 0)*3600 + (+match[2] || 0)*60 + (+match[3] || 0)) : '';
    }
    function live(d) {
        return d.live || d.is_live || d.isLive || /зрит|viewers|\blive\b/i.test(d.time || '') ||
            /^(bongacams|runetki|chaturbate|cam4)$/i.test(d.source || '');
    }
    function movieId(d) {
        if (d.source === 'tmdb' && /^\d+$/.test(d.id) && !d.first_air_date && !d.original_name &&
            !d.episode_number && !d.season_number && (!d.media_type || d.media_type === 'movie')) return 'movie/' + d.id;
    }
    function videoId(d) {
        if (typeof d.video === 'string' && d.video && L.Utils.hash) return 'v/' + L.Utils.hash(d.video) + '/' + L.Utils.hash(d.name || d.title || '');
    }
    function duration(d) {
        if (!d || live(d)) return '';
        var id = videoId(d) || movieId(d);
        var cached = id && cache.get(id);
        if (cached && Date.now() - cached[1] < 2592000000) return clock(cached[0]);
        var formatted = parseTime(d.time) || parseTime(d.duration) || parseTime(d.quality);
        if (formatted) return formatted;
        if (+d.runtime > 0 && (!d.first_air_date || d.episode_number)) return clock(+d.runtime * 60);
        return clock(d.duration_seconds || d.length_sec || d.duration || 0);
    }
    function draw(card) {
        var view = card.querySelector('.card__view');
        if (!view) return;
        var label = duration(card.card_data);
        var badge = view.querySelector('.lg-video-duration');
        if (!label) {
            if (badge) badge.remove();
            return;
        }
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'lg-video-duration';
            view.appendChild(badge);
        }
        if (badge.textContent !== label) badge.textContent = label;
        var quality = view.querySelector('.card__quality');
        if (quality && parseTime(quality.textContent) === label) quality.style.display = 'none';
    }
    function remember(id, seconds) {
        if (!clock(seconds)) return;
        cache.delete(id);
        cache.set(id, [Math.round(seconds),Date.now()]);
        while (cache.size > 500) cache.delete(cache.keys().next().value);
        clearTimeout(timer);
        timer = setTimeout(function () {
            try { localStorage.setItem(cacheKey,JSON.stringify(Array.from(cache))); } catch (ignore) {}
        }, 1200);
        document.querySelectorAll('.card').forEach(function (card) {
            var d = card.card_data;
            if (d && (movieId(d) === id || videoId(d) === id)) draw(card);
        });
    }
    function next() {
        if (working || document.hidden || !pending.size) return;
        var card = pending.values().next().value;
        pending.delete(card);
        var d = card.card_data || {};
        var rect = card.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight || rect.left >= innerWidth || rect.right <= 0) {
            setTimeout(next,0);
            return;
        }
        var id = movieId(d);
        var api = L.Api && L.Api.sources && L.Api.sources.tmdb;
        if (!id || !api || !api.get || missing.has(id) || duration(d) || !document.body.contains(card)) {
            setTimeout(next,0);
            return;
        }
        working = true;
        var done = false;
        var timeout = setTimeout(finish,12000);
        function finish(data) {
            if (done) return;
            done = true;
            clearTimeout(timeout);
            if (data && +data.runtime > 0 && String(data.id) === String(d.id)) remember(id, data.runtime*60);
            else missing.add(id);
            working = false;
            setTimeout(next,450);
        }
        try { api.get(id,{},finish,function () { finish(); }); } catch (error) { finish(); }
    }
    function show(card) {
        draw(card);
        var d = card.card_data;
        if (d && !live(d) && movieId(d) && !duration(d)) {
            pending.add(card);
            setTimeout(next,600);
        }
    }
    var observer = window.IntersectionObserver && new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (entry.isIntersecting) show(entry.target);
            else pending.delete(entry.target);
        });
    });
    function track(card) {
        if (observer) observer.observe(card);
        else draw(card);
    }
    function cards(node, callback) {
        if (node.nodeType !== 1 || node.classList.contains('lg-video-duration')) return;
        if (node.matches('.card')) callback(node);
        if (node.firstElementChild) node.querySelectorAll('.card').forEach(callback);
    }
    function untrack(card) {
        pending.delete(card);
        if (observer) observer.unobserve(card);
    }
    new MutationObserver(function (changes) {
        changes.forEach(function (change) {
            change.removedNodes.forEach(function (node) { cards(node,untrack); });
            change.addedNodes.forEach(function (node) { cards(node,track); });
        });
    }).observe(document.body,{childList:true,subtree:true});
    document.addEventListener('visibilitychange',next);
    document.addEventListener('loadedmetadata',function (event) {
        var video = event.target;
        if (video.tagName !== 'VIDEO' || !clock(video.duration) || !L.Player || !L.Player.opened() ||
            !L.Player.playdata || video.closest('.card') || video.loop) return;
        var played = L.Player.playdata();
        if (!played || !played.title || played.live || played.iptv) return;
        var ids = new Set();
        document.querySelectorAll('.card').forEach(function (card) {
            var d = card.card_data;
            if (d && !live(d) && (d.name || d.title) === played.title && videoId(d) && !duration(d)) ids.add(videoId(d));
        });
        if (ids.size === 1 && (video.currentSrc === played.url || video.src === played.url)) remember(ids.values().next().value,video.duration);
    },true);
    document.querySelectorAll('.card').forEach(track);
    window.lampaVideoDuration = true;
}());
