/* Lampa: toggle just the picture with the LG remote's green key. */
(function () {
    'use strict';
    if (window.lampaBlackScreen) return;
    var root = document.documentElement;
    var active = 'lampa-lg-black-screen';
    var style = document.createElement('style');
    style.textContent =
        'html.' + active + ',html.' + active + ' body{background:#000!important;cursor:none!important;}' +
        'html.' + active + ' body > :not(#lg-black-screen){opacity:0!important;}' +
        'html.' + active + ' video{opacity:0!important;}' +
        'html.' + active + ' :fullscreen,html.' + active + ' :-webkit-full-screen{background-color:#000!important;}' +
        '#lg-black-screen{position:fixed!important;top:0!important;left:0!important;width:100%!important;height:100%!important;background:#000!important;z-index:2147483647!important;pointer-events:none!important;}';
    document.head.appendChild(style);
    var layer = document.createElement('div');
    layer.id = 'lg-black-screen';
    layer.setAttribute('aria-hidden','true');
    var idleTimer;
    function keepLampaAwake() {
        var saver = window.Lampa && window.Lampa.Screensaver;
        if (saver && typeof saver.resetTimer === 'function') saver.resetTimer();
    }
    function restore() {
        if (idleTimer) {
            clearInterval(idleTimer);
            idleTimer = null;
            keepLampaAwake();
        }
        root.classList.remove(active);
        layer.remove();
    }
    function toggle() {
        if (root.classList.contains(active)) { restore(); return; }
        var full = document.fullscreenElement || document.webkitFullscreenElement;
        (full && full.tagName !== 'VIDEO' ? full : document.body).appendChild(layer);
        root.classList.add(active);
        var saver = window.Lampa && window.Lampa.Screensaver;
        if (saver && typeof saver.stop === 'function') saver.stop();
        keepLampaAwake();
        idleTimer = setInterval(keepLampaAwake, 10000);
    }
    var paired = localStorage.getItem('lg_screen_client');
    var screenOff = false;
    var pending = false;
    function switchPanel() {
        if (pending) return;
        pending = true;
        var socket = new WebSocket('ws://127.0.0.1:3000');
        var timer = setTimeout(function () { finish(false); }, 8000);
        function finish(ok) {
            if (!pending) return;
            pending = false;
            clearTimeout(timer);
            socket.onclose = null;
            socket.close();
            if (!ok && window.Lampa) Lampa.Noty.show('LG не подтвердил переключение экрана');
        }
        socket.onclose = function () { finish(false); };
        socket.onopen = function () {
            socket.send(JSON.stringify({
                type:'register', id:'reg',
                payload:{pairingType:'PROMPT', forcePairing:false, 'client-key':paired,
                    manifest:{manifestVersion:1, appVersion:'1.0',
                        permissions:['CONTROL_DISPLAY','CONTROL_TV_SCREEN','READ_POWER_STATE']}}
            }));
        };
        socket.onmessage = function (event) {
            var reply = JSON.parse(event.data);
            if (reply.type === 'registered') {
                if (reply.payload['client-key']) {
                    paired = reply.payload['client-key'];
                    localStorage.setItem('lg_screen_client', paired);
                }
                socket.send(JSON.stringify({
                    type:'request', id:'screen',
                    uri:'ssap://com.webos.service.tvpower/power/' + (screenOff ? 'turnOnScreen' : 'turnOffScreen'),
                    payload:{standbyMode:'active'}
                }));
            } else if (reply.id === 'screen') {
                var ok = reply.payload && reply.payload.returnValue;
                screenOff = ok && reply.payload.state === 'Screen Off';
                finish(ok || reply.error === '500 Application error' && reply.payload && reply.payload.state === 'Active');
            } else if (reply.type === 'error') finish(false);
        };
    }
    function greenKey(e) {
        if (e.keyCode !== 404 && e.key !== 'ColorF1Green' && e.code !== 'ColorF1Green') {
            if (e.type === 'keydown' && [37,38,39,40,13,461].indexOf(e.keyCode) >= 0) screenOff = false;
            return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.type === 'keyup' && !e.repeat) {
            if (paired) switchPanel();
            else toggle();
        }
    }
    ['keydown','keypress','keyup'].forEach(function (type) { window.addEventListener(type,greenKey,true); });
    document.addEventListener('visibilitychange',function () { if (document.hidden) restore(); });
    window.addEventListener('pagehide',restore);
    window.lampaBlackScreen = true;
}());
