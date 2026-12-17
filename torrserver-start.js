// Start the installed LG TorrServer only on a TV configured for its own server.
(function () {
    'use strict';
    var L = window.Lampa;
    if (!L || !window.WebOSServiceBridge || window.lgTorrStart) return;
    var enabledHost = localStorage.getItem('lg_torr_local_host');
    if (!enabledHost) return;
    var status = window.lgTorrStart = {state:'idle'};
    var checking = false;
    var lastLaunch = 0;
    var bridge;
    function configured() {
        var name = L.Storage.field('torrserver_use_link') === 'two' ? 'torrserver_url_two' : 'torrserver_url';
        var host = String(L.Storage.field(name) || '').trim().replace(/^https?:\/\//i,'').split('/')[0];
        return host === enabledHost || host === '127.0.0.1:8090' || host === 'localhost:8090';
    }
    function probe() {
        return new Promise(function (resolve) {
            var request = new XMLHttpRequest();
            request.open('GET','http://127.0.0.1:8090/echo?t=' + Date.now());
            request.timeout = 2500;
            request.onload = function () { resolve(request.status > 0); };
            request.onerror = request.ontimeout = function () { resolve(false); };
            request.send();
        });
    }
    function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve,ms); }); }
    function launch() {
        return new Promise(function (resolve) {
            bridge = new WebOSServiceBridge();
            var timer = setTimeout(function () { resolve(false); },5000);
            bridge.onservicecallback = function (result) {
                clearTimeout(timer);
                try { resolve(!!JSON.parse(result).returnValue); }
                catch (error) { resolve(false); }
            };
            bridge.call('luna://com.webos.applicationManager/launch',JSON.stringify({
                id:'torrserv.matrix.app',params:{nonUiMode:true}
            }));
        });
    }
    async function check() {
        if (checking || document.hidden || !configured()) return;
        checking = true;
        try {
            status.state = 'checking';
            if (await probe()) { status.state = 'running'; return; }
            await wait(1200);
            if (await probe()) { status.state = 'running'; return; }
            if (document.hidden || !configured() || Date.now()-lastLaunch < 60000) {
                status.state = 'waiting';
                return;
            }
            lastLaunch = Date.now();
            status.state = 'starting';
            await launch();
            for (var i=0; i<5; i++) {
                await wait(1200);
                if (await probe()) { status.state = 'started'; return; }
            }
            status.state = 'unavailable';
            if (!document.hidden) L.Noty.show('Проверьте запуск TorrServer на телевизоре');
        } catch (error) {
            status.state = 'error';
        } finally {
            checking = false;
        }
    }
    document.addEventListener('visibilitychange',check);
    window.addEventListener('pageshow',check);
    if (window.appready) check();
    else L.Listener.follow('app',function (event) { if (event.type === 'ready') check(); });
}());
