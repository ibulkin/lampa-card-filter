// Two-device encrypted change journal for the local Pisi lists.
(function () {
    'use strict';
    var key = 'paired_catalog_v1';
    var state = JSON.parse(localStorage.getItem(key) || 'null');
    if (!state || window.pairedCatalog) return;
    var keys = ['pisi_bookmarks_list','pisi_history_list'];
    var storage = Lampa.Storage;
    var sending = false, stream, retry, topic, cipher;
    var encoder = new TextEncoder(), decoder = new TextDecoder();
    var status = window.pairedCatalog = {connected:false, errors:0};
    function persist() {
        localStorage.setItem(key, JSON.stringify(state));
    }
    function version(j, item) {
        return state.versions[j + ':' + item.video] || [0,0];
    }
    function compare(a,b) { return a[0]-b[0] || a[1]-b[1]; }
    function commit(j, changes) {
        var rows = new Map();
        state.snapshot[j].forEach(function (x) { rows.set(x.video,x); });
        changes.forEach(function (op) {
            var id = j + ':' + op.video;
            if (compare(op.v,version(j,op)) <= 0) return;
            state.versions[id] = op.v;
            if (op.item) rows.set(op.video,op.item);
            else rows.delete(op.video);
        });
        var list = Array.from(rows.values()).sort(function (a,b) {
            return compare(version(j,b),version(j,a)) || a.video.localeCompare(b.video);
        });
        if (j === 1) list = list.slice(0,100);
        state.snapshot[j] = list;
    }
    var refreshTimer;
    function refreshOpenList(j, server) {
        var page = Lampa.Activity.active();
        if (!page || document.hidden) return;
        if (server) {
            if (page.component !== 'sisi_view_exsena' ||
                String(page.url).split('?')[0].split('/').pop() !== (j ? 'historys' : 'bookmarks')) return;
        } else if (!/^pisi_view_/.test(page.component) ||
            (page.sourceKey || page.url) !== (j ? 'history' : 'bookmarks')) return;
        clearTimeout(refreshTimer);
        function refresh() {
            if (document.hidden || Lampa.Activity.active() !== page) return;
            if (['content','empty'].indexOf(Lampa.Controller.enabled().name) < 0) {
                refreshTimer = setTimeout(refresh,1500);
                return;
            }
            var options = Object.assign({},page,{page:1});
            delete options.activity;
            Lampa.Activity.replace(options);
        }
        refreshTimer = setTimeout(refresh,400);
    }
    function display(j) {
        var copy = JSON.parse(JSON.stringify(state.snapshot[j]));
        storage.set(keys[j],copy,true);
        refreshOpenList(j,false);
    }
    function capture(j) {
        var list = JSON.parse(localStorage.getItem(keys[j]) || 'null');
        if (!Array.isArray(list) || list.some(function (x) {return !x || typeof x.video !== 'string';})) return;
        var old = state.snapshot[j];
        var before = new Map(old.map(function (x) {return [x.video,x];}));
        var after = new Set(list.map(function (x) {return x.video;}));
        var changes = [];
        function append(row, item) {
            var time = Math.max(Date.now(),version(j,row)[0]+1,(state.lastTime||0)+1);
            state.lastTime = time;
            var op = {seq:++state.seq,j:j,video:row.video,item:item,v:[time,state.me]};
            changes.push(op);
            state.out.push(op);
        }
        old.forEach(function (x) {if (!after.has(x.video)) append(x,null);});
        list.slice().reverse().forEach(function (x) {
            var prev = before.get(x.video);
            if (!prev || (list[0] === x && old[0].video !== x.video) ||
                JSON.stringify(prev.bookmark) !== JSON.stringify(x.bookmark)) append(x,x);
        });
        if (!changes.length) return;
        commit(j,changes);
        persist();
        flush();
    }
    function failed() {
        status.errors++;
        clearTimeout(retry);
        retry = setTimeout(flush,30000);
    }
    async function post(message) {
        var iv = crypto.getRandomValues(new Uint8Array(12));
        var plain = encoder.encode(JSON.stringify(message));
        var encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv:iv},cipher,plain);
        var body = btoa(String.fromCharCode.apply(null,iv)+String.fromCharCode.apply(null,new Uint8Array(encrypted)));
        var response = await fetch(topic,{method:'POST',credentials:'omit',body:body});
        if (!response.ok) throw Error('relay');
    }
    function signal(hello) {
        post({from:state.me,ack:state.received,hello:hello,at:Date.now()}).catch(failed);
    }
    async function flush() {
        if (sending || !cipher || !state.out.length || document.hidden) return;
        sending = true;
        var through = state.seq;
        try {
            var pending = state.out.slice();
            for (var i=0;i<pending.length;) {
                var group = [pending[i++]];
                while (i<pending.length && encoder.encode(JSON.stringify(group.concat(pending[i]))).length<2400) group.push(pending[i++]);
                var text = JSON.stringify(group);
                var parts = text.match(/[\s\S]{1,600}/gu);
                if (encoder.encode(text).length < 2400) parts = [text];
                for (var n=0;n<parts.length;n++) {
                    await post({from:state.me,first:group[0].seq,total:parts.length,n:n,text:parts[n]});
                }
            }
        } catch (error) { failed(); }
        finally {
            sending = false;
            if (state.out.length) {
                clearTimeout(retry);
                retry = setTimeout(flush,state.seq > through ? 100 : 120000);
            }
        }
    }
    var batches = new Map(), ready = new Map(), ackTimer;
    async function receive(event) {
        var bytes = Uint8Array.from(atob(JSON.parse(event.data).message),function (c) {return c.charCodeAt(0);});
        var plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},cipher,bytes.slice(12));
        var m = JSON.parse(decoder.decode(plain));
        if (m.from === state.me) return;
        if (m.server === 0 || m.server === 1) {
            if (Math.abs(Date.now()-m.at)<30000) refreshOpenList(m.server,true);
            return;
        }
        if (typeof m.ack === 'number') {
            if (state.out.length && m.ack >= state.out[0].seq) {
                state.out = state.out.filter(function (op) {return op.seq>m.ack;});
                persist();
            }
            if (m.hello && Math.abs(Date.now()-m.at)<30000) { signal(false); flush(); }
            return;
        }
        var id = m.first + ':' + m.total;
        var batch = batches.get(id) || new Map();
        batch.set(m.n,m.text);
        batches.set(id,batch);
        if (batch.size !== m.total) return;
        batches.delete(id);
        var text = '';
        for (var i=0;i<m.total;i++) text += batch.get(i);
        JSON.parse(text).forEach(function (op) { if (op.seq>state.received) ready.set(op.seq,op); });
        var groups = [[],[]];
        while (ready.has(state.received+1)) {
            var op = ready.get(++state.received);
            ready.delete(state.received);
            groups[op.j].push(op);
        }
        groups.forEach(function (ops,j) {
            if (!ops.length) return;
            commit(j,ops);
            display(j);
        });
        persist();
        clearTimeout(ackTimer);
        ackTimer=setTimeout(function () {signal(false);},600);
    }
    function start() {
        if (stream) stream.close();
        status.connected = false;
        if (document.hidden) return;
        stream = new EventSource(topic+'/sse?since=all');
        stream.onmessage = function (e) {receive(e).catch(failed);};
        stream.onopen = function () {
            if (status.connected) return;
            status.connected = true;
            signal(true);
            flush();
        };
        stream.onerror = function () {
            status.connected = false;
            if (stream.readyState===2) setTimeout(start,60000);
        };
    }
    async function init() {
        var secret = Uint8Array.from(atob(state.secret),function (c) {return c.charCodeAt(0);});
        var hash = new Uint8Array(await crypto.subtle.digest('SHA-256',secret));
        topic = 'https://ntfy.sh/lc-'+Array.from(hash.slice(0,20),function (c) {return ('0'+c.toString(16)).slice(-2);}).join('');
        cipher = await crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt','decrypt']);
        document.addEventListener('visibilitychange',start);
        window.addEventListener('online',start);
        start();
    }
    // The server already shares these lists. Only notify the other open view.
    var open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method,url) {
        var change = /^https?:\/\/api\.xsena\.red\/sisi\/(bookmark|history)\/(add|remove)(?:[?]|$)/i.exec(String(url));
        if (change) this.addEventListener('load',function () {
            if (cipher && this.status >= 200 && this.status < 300) {
                post({from:state.me,server:change[1] === 'history' ? 1 : 0,at:Date.now()}).catch(failed);
            }
        },{once:true});
        return open.apply(this,arguments);
    };
    storage.listener.follow('change',function (e) {
        var j = keys.indexOf(e.name);
        if (j>=0) capture(j);
    });
    keys.forEach(function (_,j) {capture(j);});
    init().catch(failed);
}());
