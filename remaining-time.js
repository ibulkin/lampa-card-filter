// Remaining media time on the right of the native Lampa timeline.
(function () {
    'use strict';
    if (window.lampaRemainingTime) return;
    var style = document.createElement('style');
    style.textContent =
        '.player.lg-countdown .player-info__time-end,' +
        '.player.lg-countdown .player-panel__line-one .player-panel__timeend{display:none!important}' +
        '.lg-remaining-time{display:none}' +
        '.player.lg-countdown .lg-remaining-time{display:block;margin-left:auto;white-space:nowrap;' +
        'color:inherit;font:inherit;font-variant-numeric:tabular-nums;pointer-events:none}';
    document.head.appendChild(style);

    function pad(n) { return n < 10 ? '0' + n : String(n); }
    function remaining(duration, position) {
        var seconds = Math.max(0, Math.ceil(duration - position));
        var hours = Math.floor(seconds / 3600);
        return 'Осталось ' + (hours ? hours + ':' : '') +
            pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60);
    }
    function update(video) {
        if (!video || video.tagName !== 'VIDEO') return;
        var player = video.closest('.player');
        if (!player || !video.classList.contains('player-video__video')) return;
        var line = player.querySelector('.player-panel__line-one');
        var duration = video.duration;
        var position = video.currentTime;
        if (!line || !isFinite(duration) || duration <= 0 || !isFinite(position) ||
            player.matches('.iptv, .tv') || video.readyState === 0) {
            player.classList.remove('lg-countdown');
            return;
        }
        var label = line.querySelector('.lg-remaining-time');
        if (!label) {
            label = document.createElement('div');
            label.className = 'lg-remaining-time';
            line.appendChild(label);
        }
        var text = remaining(duration, position);
        if (label.textContent !== text) label.textContent = text;
        if (!player.classList.contains('lg-countdown')) player.classList.add('lg-countdown');
    }
    function refresh() { document.querySelectorAll('.player video.player-video__video').forEach(update); }
    function onVideo(event) { update(event.target); }
    ['loadedmetadata','durationchange','timeupdate','seeking','seeked','pause','ended','emptied','ratechange'].forEach(function (type) {
        document.addEventListener(type,onVideo,true);
    });
    if (window.Lampa && Lampa.Player && Lampa.Player.listener) {
        Lampa.Player.listener.follow('start',function () { setTimeout(refresh,300); });
    }
    document.addEventListener('visibilitychange',refresh);
    refresh();
    window.lampaRemainingTime = true;
}());
