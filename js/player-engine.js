/* Stream TV - player-engine.js : motori di riproduzione (AVPlay Tizen / HTML5 fallback)
 *
 * Il motore AVPlay e' derivato dal ponte avplay-videojs.js di KoolTV-Tizen23.
 * L'interfaccia pubblica resta quella di Stream TV (open/play/pause/seekTo/...),
 * quindi OSD, pannelli e grafica non cambiano.
 *
 * Cosa arriva dal player KoolTV:
 * - un solo proprietario della sessione AVPlay e un contatore di sessione:
 *   i callback in ritardo di un canale precedente non toccano il nuovo;
 * - battito ogni 250 ms: stato, tempo, durata, seek di ripresa in attesa,
 *   rilevamento del READY anche quando prepareAsync non richiama il callback;
 * - listener con i nomi minuscoli dell'API Tizen (onbufferingstart, ...);
 * - fallback una volta sull'altro formato del canale Live (.m3u8 <-> .ts);
 * - setBufferingParam e rettangolo video scalato sulla tela 1920x1080;
 * - trasparenza della pagina (html.avplay-on) per lasciar vedere il piano video.
 */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    STV.Player = STV.Player || {};

    var ASPECTS = [
        { id: 'auto', label: 'Auto', method: 'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO', fit: 'contain' },
        { id: 'fit', label: 'Adatta', method: 'PLAYER_DISPLAY_MODE_LETTER_BOX', fit: 'contain' },
        { id: 'zoom', label: 'Riempi', method: 'PLAYER_DISPLAY_MODE_CROPPED_FULL', fit: 'cover' },
        { id: 'stretch', label: 'Estendi', method: 'PLAYER_DISPLAY_MODE_FULL_SCREEN', fit: 'fill' }
    ];

    function nowMs() { return (new Date()).getTime(); }

    function stateOf(a) {
        try {
            if (a && typeof a.getState === 'function') {
                return String(a.getState() || '').toUpperCase();
            }
        } catch (e) { /* alcuni firmware non espongono getState */ }
        return '';
    }

    /* Alcuni firmware/stream AVPlay riportano getDuration() in secondi
       (es. 5400 per 90 minuti) mentre getCurrentTime() resta in millisecondi.
       Senza normalizzare, il salto verrebbe tagliato a pochi secondi e
       barra e video sembrerebbero tornare indietro. */
    function durataMs(d, posMs) {
        d = Number(d);
        if (!isFinite(d) || d <= 0) { return 0; }
        if (d >= 60 && d <= 21600) { return Math.round(d * 1000); }
        if (d <= 21600 && posMs > d * 100) { return Math.round(d * 1000); }
        return d;
    }

    /* L'altro formato dello stesso canale: i pannelli Xtream servono i canali
       in MPEG-TS (.ts) oppure in HLS (.m3u8), e non tutti accettano entrambi. */
    function urlAlternativa(url) {
        var s = String(url || ''), taglio, base, coda, m;
        if (!s) { return ''; }
        taglio = s.search(/[?#]/);
        base = taglio >= 0 ? s.slice(0, taglio) : s;
        coda = taglio >= 0 ? s.slice(taglio) : '';
        m = /^(.*)\.m3u8$/i.exec(base);
        if (m) { return m[1] + '.ts' + coda; }
        m = /^(.*)\.ts$/i.exec(base);
        if (m) { return m[1] + '.m3u8' + coda; }
        /* URL incapsulato nel relay: .../r/http%3A%2F%2F...%2F123.m3u8%3Ftoken%3Dx */
        m = /^(.*)\.m3u8((?:%3F|%23).*)?$/i.exec(s);
        if (m) { return m[1] + '.ts' + (m[2] || ''); }
        m = /^(.*)\.ts((?:%3F|%23).*)?$/i.exec(s);
        if (m) { return m[1] + '.m3u8' + (m[2] || ''); }
        return '';
    }

    function erroreInfo(err) {
        var testo = '', messaggio = '', codice = 4, numero, su;
        if (err && typeof err === 'object') {
            testo = String(err.code !== undefined && err.code !== null && err.code !== '' ? err.code :
                (err.name || err.type || err.message || ''));
            messaggio = String(err.message || err.msg || '');
        } else if (err !== undefined && err !== null) {
            testo = String(err);
        }
        if (!messaggio) { messaggio = testo; }
        su = testo.toUpperCase();
        numero = Number(testo);
        if (testo !== '' && isFinite(numero)) {
            /* Numeri AVPlay: 6 = connessione/rete, gli altri = contenuto. */
            codice = numero === 6 ? 2 : 4;
        } else if (su.indexOf('CONNECTION') >= 0 || su.indexOf('NETWORK') >= 0 || su.indexOf('TIMEOUT') >= 0) {
            codice = 2;
        }
        return { code: codice, message: messaggio || 'Errore di riproduzione', raw: err };
    }

    /* ------------------------------------------------------------------ *
     *  AVPlay (Samsung Tizen TV) - ponte derivato da KoolTV
     * ------------------------------------------------------------------ */
    var avvioInAttesa = null;  /* motore con l'avvio differito in coda */
    var classiAccese = false;

    function motoreAv() {
        try {
            return (window.webapis && window.webapis.avplay &&
                typeof window.webapis.avplay.open === 'function') ? window.webapis.avplay : null;
        } catch (e) { return null; }
    }

    /* Il <object> AVPlay deve stare in body, fuori dalla pagina: il piano
       video vero sta dietro la pagina, l'oggetto deve solo esistere. */
    function superficie() {
        if (!motoreAv()) { return null; }
        var o = document.getElementById('av-player');
        if (!o && document.body) {
            o = document.createElement('object');
            o.id = 'av-player';
            o.setAttribute('type', 'application/avplayer');
            o.className = 'avplayer-surface';
            document.body.insertBefore(o, document.body.firstChild);
        }
        return o;
    }

    /* Un solo avvio in coda alla volta: se un motore nuovo chiede AVPlay,
       il timer di un avvio precedente non deve scattare dopo e portargli
       via il canale. */
    function fermaAvvio(p) {
        if (!p) { return; }
        if (p.timerAvvio !== null && typeof p.timerAvvio !== 'undefined') {
            try { clearTimeout(p.timerAvvio); } catch (e) { /* ignore */ }
            p.timerAvvio = null;
        }
        if (avvioInAttesa === p) { avvioInAttesa = null; }
    }

    function accendiTrasparenza(accesa) {
        accesa = !!accesa;
        if (accesa === classiAccese) { return; }
        classiAccese = accesa;
        try {
            var r = document.documentElement;
            if (!r) { return; }
            var c = String(r.className || '');
            if (accesa) {
                if (!/(^| )avplay-on(?= |$)/.test(c)) { r.className = (c ? c + ' ' : '') + 'avplay-on'; }
            } else {
                r.className = c.replace(/(^| )avplay-on(?= |$)/g, '').replace(/^\s+|\s+$/g, '');
            }
        } catch (e2) { /* ignore */ }
    }

    var AvEngine = {
        cb: null,
        live: false,
        url: '',
        session: 0,
        prepared: false,
        preparing: false,
        playing: false,
        paused: true,
        buffering: false,
        ended: false,
        desirePlay: true,
        opened: false,
        altTried: false,
        startedAt: 0,
        playAt: 0,
        seenPlaying: false,
        prepareOk: null,
        timer: null,
        beatNow: null,
        timerAvvio: null,
        lastTime: -1,
        lastDuration: -1,
        aspectIdx: 2,
        rectKey: '',
        pendingSeek: null,
        seekBusy: false,
        seekQueue: null,
        seekDone: null,
        seekTimer: null,
        seekToken: 0,

        available: function () { return !!motoreAv(); },
        api: function () { return motoreAv(); },

        open: function (url, cb, opts) {
            this.cb = cb || null;
            this.live = !!(opts && opts.live);
            this.url = String(url || '');
            this.altTried = false;
            this.aspectIdx = (STV.Player && typeof STV.Player.aspectIdx === 'number') ? STV.Player.aspectIdx : 2;
            this.desirePlay = !(opts && opts.autoplay === false);
            this._ricarica(this.url);
        },

        /* Come il ricarica() di KoolTV: invalida subito la sessione vecchia
           e mette l'apertura vera al giro successivo. */
        _ricarica: function (url) {
            var self = this;
            fermaAvvio(this);
            fermaAvvio(avvioInAttesa);
            this.prepared = false;
            this.preparing = false;
            this.playing = false;
            this.paused = true;
            this.buffering = false;
            this.ended = false;
            this.startedAt = 0;
            this.playAt = 0;
            this.seenPlaying = false;
            this.lastTime = -1;
            this.lastDuration = -1;
            this.prepareOk = null;
            this._clearSeekState('closed');
            this._chiudiAvplay(true);
            fermaAvvio(avvioInAttesa);
            avvioInAttesa = this;
            this.timerAvvio = window.setTimeout(function () {
                self.timerAvvio = null;
                if (avvioInAttesa === self) { avvioInAttesa = null; }
                if (!self.cb) { return; }
                self._avvia(url);
            }, 0);
        },

        _avvia: function (url) {
            var self = this, a = motoreAv(), session;

            fermaAvvio(this);
            if (avvioInAttesa && avvioInAttesa !== this) { fermaAvvio(avvioInAttesa); }
            if (!a) { this._fail('AVPlay non disponibile'); return; }
            url = String(url === undefined ? (this.url || '') : url).replace(/^\s+|\s+$/g, '');
            this.url = url;
            if (!url) { this._fail({ code: 4, message: 'sorgente assente' }); return; }

            this._chiudiAvplay(true);
            session = this.session;
            this.prepared = false;
            this.preparing = true;
            this.playing = false;
            this.paused = true;
            this.buffering = false;
            this.ended = false;
            this.startedAt = nowMs();
            this.playAt = 0;
            this.seenPlaying = false;
            this.lastTime = -1;
            this.lastDuration = -1;
            this.rectKey = '';
            this.prepareOk = null;

            this._startHeartbeat();
            /* La pagina deve essere trasparente GIA' quando il piano video compare. */
            accendiTrasparenza(true);

            function viva() {
                return !!self.cb && self.session === session;
            }
            function preparazioneRiuscita() {
                self._onPrepared(session);
            }
            function preparazioneFallita(codice) {
                if (!viva() || self.prepared) { return; }
                self.prepareOk = null;
                self.preparing = false;
                if (self._tryAlternative()) { return; }
                self._fail(codice);
            }

            try {
                superficie();
                this.opened = true;
                a.open(this.url);
                this._applyAspect();
                this.rectKey = '';
                this._measure();
                try { a.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', 3); } catch (e0) { /* opzionale */ }

                /* I callback che non servono (onevent, onsubtitlechange) non si
                   dichiarano: sul Tizen 2.3 il dispatcher nativo e' piu' severo.
                   I nomi sono quelli minuscoli dell'API AVPlay. */
                var ascoltatore = {
                    onbufferingstart: function () {
                        if (!viva()) { return; }
                        self.buffering = true;
                        if (self.cb.onBufferingStart) { self.cb.onBufferingStart(); }
                    },
                    onbufferingprogress: function (percento) {
                        if (!viva()) { return; }
                        if (self.cb.onBufferingProgress) { self.cb.onBufferingProgress(percento); }
                    },
                    onbufferingcomplete: function () {
                        if (!viva()) { return; }
                        self.buffering = false;
                        if (self.cb.onBufferingComplete) { self.cb.onBufferingComplete(); }
                    },
                    oncurrentplaytime: function (ms) {
                        var t;
                        if (!viva() || self.pendingSeek || self.seekBusy) { return; }
                        t = Number(ms);
                        if (!isFinite(t) || t < 0) { return; }
                        if (t !== self.lastTime) {
                            self.lastTime = t;
                            if (self.cb.onTime) { self.cb.onTime(t); }
                        }
                    },
                    onstreamcompleted: function () {
                        if (!viva()) { return; }
                        if (self.live) {
                            if (self._tryAlternative()) { return; }
                            self._fail({ code: 'CONNECTION_FAILED', message: 'diretta terminata' });
                            return;
                        }
                        self.ended = true;
                        self.playing = false;
                        self.paused = true;
                        if (self.cb.onEnded) { self.cb.onEnded(); }
                    },
                    onerror: function (err) {
                        var testo;
                        if (!viva()) { return; }
                        testo = err && typeof err === 'object'
                            ? String(err.code || err.name || err.type || err.message || '')
                            : (err === undefined || err === null ? '' : String(err));
                        testo = testo.toUpperCase();
                        if (testo === 'PLAYER_ERROR_NONE' || testo === 'NONE') { return; }
                        self._onError(session, err);
                    }
                };
                try {
                    a.setListener(ascoltatore);
                } catch (eL) {
                    try {
                        a.setListener({
                            onbufferingstart: ascoltatore.onbufferingstart,
                            onbufferingcomplete: ascoltatore.onbufferingcomplete,
                            oncurrentplaytime: ascoltatore.oncurrentplaytime,
                            onstreamcompleted: ascoltatore.onstreamcompleted,
                            onerror: ascoltatore.onerror
                        });
                    } catch (eL2) { /* il battito copre comunque tempo e READY */ }
                }

                /* Alcuni firmware arrivano a READY senza chiamare mai il
                   successCallback di prepareAsync: il battito lo rileva. */
                this.prepareOk = preparazioneRiuscita;
                if (typeof a.prepareAsync === 'function') {
                    a.prepareAsync(preparazioneRiuscita, preparazioneFallita);
                } else {
                    a.prepare();
                    window.setTimeout(preparazioneRiuscita, 0);
                }
            } catch (e) {
                if (viva()) {
                    this.preparing = false;
                    if (this._tryAlternative()) { return; }
                    this._fail(e);
                }
            }
        },

        _onPrepared: function (session) {
            var a, d;
            if (session !== this.session || this.prepared || !this.cb) { return; }
            a = this.api();
            this.prepareOk = null;
            this.preparing = false;
            this.prepared = true;
            this.playing = false;
            this.paused = true;
            /* Prima il modo, poi il rettangolo: su alcuni firmware il modo
               riporta il rettangolo a schermo intero. */
            this._applyAspect();
            this.rectKey = '';
            this._measure();
            if (a) {
                try {
                    d = durataMs(a.getDuration(), this.lastTime > 0 ? this.lastTime : 0);
                    if (d > 0) { this.lastDuration = d; }
                } catch (e) { /* durata non ancora disponibile */ }
            }
            if (this.cb && this.cb.onPrepared) {
                try { this.cb.onPrepared(); } catch (eCb) { if (window.console && console.error) { console.error(eCb); } }
            }
            if (session !== this.session || !this.cb) { return; }
            if (this.desirePlay) {
                if (!this.playing) {
                    try {
                        this.playAt = nowMs();
                        this.playing = true;
                        this.paused = false;
                        this.ended = false;
                        if (a) { a.play(); }
                    } catch (ePlay) {
                        if (this._tryAlternative()) { return; }
                        this._fail(ePlay);
                        return;
                    }
                }
                if (session === this.session) { this._applyPending(); }
            } else {
                this.paused = true;
            }
        },

        _onError: function (session, err) {
            if (session !== this.session) { return; }
            if (this._tryAlternative()) { return; }
            this._fail(err);
        },

        /* Un solo tentativo con l'altro formato, per la Diretta. Torna vero
           se ha riaperto la sessione con l'URL alternativo: chi chiama non
           deve emettere l'errore. La trasparenza resta accesa. */
        _tryAlternative: function () {
            if (!this.live || this.altTried) { return false; }
            var attuale = String(this.url || '');
            var alt = urlAlternativa(attuale);
            if (!alt || alt === attuale) { return false; }
            this.altTried = true;
            this.prepareOk = null;
            this.preparing = false;
            this.prepared = false;
            try { this._chiudiAvplay(true); } catch (e) { /* ignore */ }
            if (!this.cb) { return true; }
            try {
                this._avvia(alt);
            } catch (e2) {
                this._fail(e2);
            }
            return true;
        },

        _fail: function (err) {
            var info = erroreInfo(err);
            this.prepareOk = null;
            this._chiudiAvplay(false);
            this._clearSeekState('error');
            this.playing = false;
            this.paused = false;
            this.buffering = false;
            this.ended = false;
            if (this.cb && this.cb.onError) {
                try { this.cb.onError(info); } catch (e) { /* il player gestisce l'errore */ }
            }
        },

        play: function () {
            var self = this, a = this.api(), st;
            if (!this.cb) { return; }
            this.desirePlay = true;
            if (!a) { return; }
            /* L'avvio differito e' gia' in coda: non aprirlo due volte. */
            if (this.timerAvvio !== null) { return; }
            if (!this.prepared) {
                if (!this.preparing) { this._avvia(this.url); }
                return;
            }
            try {
                st = stateOf(a);
                if (st === 'PLAYING') {
                    this.playing = true;
                    this.paused = false;
                    this.playAt = nowMs();
                    return;
                }
                if (st === 'READY' || st === 'PAUSED' || !st) {
                    this.playAt = nowMs();
                    this.playing = true;
                    this.paused = false;
                    this.ended = false;
                    a.play();
                    this._applyPending();
                    window.setTimeout(function () { self._applyPending(); }, 0);
                    return;
                }
                /* IDLE/NONE: la sessione non c'e' piu', si riapre. */
                this.prepared = false;
                this._avvia(this.url);
            } catch (e) {
                this._onError(this.session, e);
            }
        },

        pause: function () {
            var a = this.api(), st;
            this.desirePlay = false;
            this.playing = false;
            this.paused = true;
            if (!a || !this.prepared) { return; }
            try {
                st = stateOf(a);
                if (st === 'PLAYING') { a.pause(); }
            } catch (e) { /* ignore */ }
        },

        seekTo: function (ms, done) {
            var t = Math.round(ms), a = this.api(), st;
            if (!isFinite(t) || t < 0) { t = 0; }
            if (!this.prepared) {
                this._queuePending(t, done);
                return;
            }
            st = stateOf(a);
            if (st && st !== 'PLAYING' && st !== 'PAUSED') {
                this._queuePending(t, done);
                return;
            }
            this._dropPending();
            if (this.seekBusy) {
                if (this.seekQueue && this.seekQueue.done) {
                    try { this.seekQueue.done(null, true); } catch (e0) { /* ignore */ }
                }
                this.seekQueue = { ms: t, done: done || null };
                return;
            }
            this._runSeek(t, done || null);
        },

        _queuePending: function (ms, done) {
            if (this.pendingSeek && this.pendingSeek.done) {
                try { this.pendingSeek.done(null, true); } catch (e) { /* ignore */ }
            }
            this.pendingSeek = { ms: ms, done: done || null, since: nowMs() };
        },

        _dropPending: function () {
            var p = this.pendingSeek;
            this.pendingSeek = null;
            if (p && p.done) { try { p.done(null, true); } catch (e) { /* ignore */ } }
        },

        _applyPending: function () {
            var p = this.pendingSeek, a = this.api(), st;
            if (!p || this.seekBusy) { return false; }
            if (!this.prepared || !a) { return false; }
            st = stateOf(a);
            if (st && st !== 'PLAYING' && st !== 'PAUSED') { return false; }
            this.pendingSeek = null;
            this._runSeek(p.ms, p.done);
            return true;
        },

        _runSeek: function (ms, done) {
            var self = this, a = this.api(), session = this.session, finished = false, token = ++this.seekToken;
            if (!a) {
                if (done) { try { done('seek', false); } catch (e0) { /* ignore */ } }
                return;
            }
            this.seekBusy = true;
            this.seekDone = done || null;
            function finish(err, superseded) {
                if (finished) { return; }
                finished = true;
                if (token !== self.seekToken || session !== self.session) { return; }
                if (self.seekTimer) { clearTimeout(self.seekTimer); self.seekTimer = null; }
                self.seekBusy = false;
                self.seekDone = null;
                if (done) { try { done(err || null, !!superseded); } catch (e1) { /* ignore */ } }
                var q = self.seekQueue;
                self.seekQueue = null;
                if (q) { self._runSeek(q.ms, q.done); }
            }
            /* alcuni firmware non richiamano mai i callback di seekTo: sblocca dopo un timeout */
            this.seekTimer = setTimeout(function () { finish(null); }, 2000);
            try {
                a.seekTo(ms, function () { finish(null); }, function (e) { finish(e || 'seek'); });
            } catch (e) {
                try {
                    /* fallback per implementazioni che accettano solo il timestamp */
                    a.seekTo(ms);
                    finish(null);
                } catch (e2) {
                    finish(e2 || e || 'seek');
                }
            }
        },

        _clearSeekState: function (reason) {
            var p = this.pendingSeek, q = this.seekQueue, d = this.seekDone;
            this.pendingSeek = null;
            this.seekQueue = null;
            this.seekDone = null;
            this.seekToken++;
            this.seekBusy = false;
            if (this.seekTimer) { clearTimeout(this.seekTimer); this.seekTimer = null; }
            if (p && p.done) { try { p.done(reason || 'closed', true); } catch (e) { /* ignore */ } }
            if (q && q.done) { try { q.done(reason || 'closed', true); } catch (e2) { /* ignore */ } }
            if (d) { try { d(reason || 'closed', true); } catch (e3) { /* ignore */ } }
        },

        _startHeartbeat: function () {
            var self = this;
            this._stopHeartbeat();
            this.timer = window.setInterval(function () { self._beat(); }, 250);
            /* Battito immediato, come il costruttore di KoolTV. */
            this.beatNow = window.setTimeout(function () {
                self.beatNow = null;
                if (self.timer) { self._beat(); }
            }, 0);
        },

        _stopHeartbeat: function () {
            if (this.timer) { clearInterval(this.timer); this.timer = null; }
            if (this.beatNow) { clearTimeout(this.beatNow); this.beatNow = null; }
        },

        _beat: function () {
            var self = this, a = this.api(), st, t, d, p, session = this.session;
            if (!this.cb || !a) { return; }
            this._measure();

            st = stateOf(a);
            if (st === 'READY' && this.preparing && !this.prepared && typeof this.prepareOk === 'function') {
                var ok = this.prepareOk;
                this.prepareOk = null;
                try { ok(); } catch (ePronto) { /* ignore */ }
                if (!this.cb || this.session !== session) { return; }
                st = stateOf(a);
            } else if (st === 'IDLE' && this.preparing && !this.prepared && this.live && !this.altTried &&
                    this.startedAt && nowMs() - this.startedAt > 8000) {
                /* La preparazione non risponde (ne' successo ne' errore) da
                   troppo: per la Diretta si prova l'altro formato. */
                if (this._tryAlternative()) { return; }
            }
            if (st === 'READY' && this.prepared && this.desirePlay && this.paused === false && !this.seenPlaying &&
                    this.live && !this.altTried && this.playAt && nowMs() - this.playAt > 4000) {
                /* play() chiesto, ma il flusso non e' mai entrato in PLAYING:
                   per la Diretta si prova l'altro formato. */
                if (this._tryAlternative()) { return; }
            }

            if (st === 'PLAYING') {
                this.seenPlaying = true;
                this.playing = true;
                this.paused = false;
            } else if (st === 'PAUSED') {
                this.paused = true;
            }

            if (this.pendingSeek) {
                p = this.pendingSeek;
                if (nowMs() - p.since > 8000) {
                    this.pendingSeek = null;
                    if (p.done) { try { p.done('seek-timeout', false); } catch (e0) { /* ignore */ } }
                } else {
                    this._applyPending();
                }
            }

            if (this.prepared && !this.pendingSeek && !this.seekBusy) {
                t = -1;
                try { t = Number(a.getCurrentTime()); } catch (e1) { /* ignore */ }
                if (isFinite(t) && t >= 0 && t !== this.lastTime) {
                    this.lastTime = t;
                    if (this.cb && this.cb.onTime) { this.cb.onTime(t); }
                }
            }
            d = -1;
            try { d = durataMs(a.getDuration(), this.lastTime > 0 ? this.lastTime : 0); } catch (e2) { /* ignore */ }
            if (d > 0) { this.lastDuration = d; }
        },

        _applyAspect: function () {
            var a = this.api(), m;
            if (!a) { return; }
            m = (ASPECTS[this.aspectIdx] || ASPECTS[2]).method;
            try {
                a.setDisplayMethod(m);
            } catch (e) {
                /* I firmware vecchi conoscono solo LETTER_BOX e FULL_SCREEN:
                   per "Riempi" si ripiega su FULL_SCREEN, poi su LETTER_BOX. */
                if (m === 'PLAYER_DISPLAY_MODE_CROPPED_FULL') {
                    try { a.setDisplayMethod('PLAYER_DISPLAY_MODE_FULL_SCREEN'); }
                    catch (e2) { try { a.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e3) { /* ignore */ } }
                } else if (m !== 'PLAYER_DISPLAY_MODE_LETTER_BOX') {
                    try { a.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e4) { /* ignore */ }
                }
            }
            this.rectKey = '';
        },

        _measure: function () {
            var a = this.api(), el, r = null, x = 0, y = 0, w = 1920, h = 1080;
            var vw, vh, rx, ry, chiave;
            if (!a) { return; }
            vw = document.documentElement.clientWidth || window.innerWidth || 1920;
            vh = document.documentElement.clientHeight || window.innerHeight || 1080;
            if (!(vw > 0)) { vw = 1920; }
            if (!(vh > 0)) { vh = 1080; }
            rx = 1920 / vw;
            ry = 1080 / vh;
            el = document.getElementById('layer-player');
            if (el) {
                try { r = el.getBoundingClientRect(); } catch (e) { r = null; }
            }
            if (r && r.width > 1 && r.height > 1) {
                x = Math.round(r.left * rx);
                y = Math.round(r.top * ry);
                w = Math.round(r.width * rx);
                h = Math.round(r.height * ry);
            }
            if (x < 0) { w += x; x = 0; }
            if (y < 0) { h += y; y = 0; }
            if (x + w > 1920) { w = 1920 - x; }
            if (y + h > 1080) { h = 1080 - y; }
            if (w < 1) { w = 1; }
            if (h < 1) { h = 1; }
            chiave = x + ',' + y + ',' + w + ',' + h;
            if (chiave === this.rectKey) { return; }
            this.rectKey = chiave;
            try { a.setDisplayRect(x, y, w, h); } catch (e2) { /* ignore */ }
        },

        _setTransparency: function (on) {
            accendiTrasparenza(on);
        },

        getPosition: function () {
            var a = this.api(), t;
            if (a && this.prepared) {
                try {
                    t = Number(a.getCurrentTime());
                    if (isFinite(t) && t >= 0) { return t; }
                } catch (e) { /* ignore */ }
            }
            return this.lastTime > 0 ? this.lastTime : 0;
        },
        getDuration: function () {
            var a = this.api(), d = 0;
            if (a) {
                try {
                    d = durataMs(a.getDuration(), this.lastTime > 0 ? this.lastTime : 0);
                    if (d > 0) { return d; }
                } catch (e) { /* ignore */ }
            }
            return this.lastDuration > 0 ? this.lastDuration : 0;
        },
        getTracks: function () {
            try {
                var t = this.api().getTotalTrackInfo();
                return (t && typeof t.length === 'number') ? t : [];
            } catch (e) { return []; }
        },
        selectTrack: function (type, index) {
            try { this.api().setSelectTrack(type, index); return true; } catch (e) { return false; }
        },
        setAspect: function (idx) {
            this.aspectIdx = idx;
            this._applyAspect();
            this._measure();
        },
        resize: function () {
            this.rectKey = '';
            this._measure();
        },
        release: function () {
            accendiTrasparenza(false);
        },
        close: function (keepSurface) {
            fermaAvvio(this);
            this._chiudiAvplay(!!keepSurface);
            this._clearSeekState('closed');
            this.cb = null;
            this.desirePlay = false;
            this.playing = false;
            this.paused = false;
            this.buffering = false;
            this.ended = false;
        },
        _chiudiAvplay: function (nonToccareClasse) {
            this.session++;
            this._stopHeartbeat();
            this._closeAv();
            this.prepared = false;
            this.preparing = false;
            this.prepareOk = null;
            this.playAt = 0;
            this.seenPlaying = false;
            this.buffering = false;
            this.playing = false;
            this.paused = true;
            if (!nonToccareClasse) { accendiTrasparenza(false); }
        },
        _closeAv: function () {
            var a = this.api(), st;
            if (!a || !this.opened) { return; }
            this.opened = false;
            try {
                st = stateOf(a);
                if (st === 'PLAYING' || st === 'PAUSED') { a.stop(); }
            } catch (e) { /* ignore */ }
            try { a.close(); } catch (e2) { /* ignore */ }
        }
    };

    /* ------------------------------------------------------------------ *
     *  HTML5 <video> (fallback desktop / browser di sviluppo)
     * ------------------------------------------------------------------ */
    var Html5Engine = {
        cb: null,
        v: null,
        session: 0,
        prepared: false,
        pendingSeek: null,
        lastTime: 0,

        available: function () { return true; },
        el: function () {
            if (!this.v) { this.v = document.getElementById('html5-video'); }
            return this.v;
        },

        open: function (url, cb, opts) {
            var self = this, v, session;
            this.close(true);
            this.cb = cb || null;
            this.session++;
            session = this.session;
            this.prepared = false;
            this.pendingSeek = null;
            v = this.el();
            if (!v) {
                if (this.cb && this.cb.onError) { this.cb.onError('video assente'); }
                return;
            }
            v.onloadedmetadata = function () {
                if (session !== self.session) { return; }
                if (!self.prepared) {
                    self.prepared = true;
                    if (self.cb && self.cb.onPrepared) { self.cb.onPrepared(); }
                }
                self._applyPending();
            };
            v.onerror = function () {
                if (session !== self.session) { return; }
                if (!v.error) { return; }
                if (self.cb && self.cb.onError) { self.cb.onError(v.error); }
            };
            v.onwaiting = function () {
                if (session === self.session && self.prepared && self.cb && self.cb.onBufferingStart) {
                    self.cb.onBufferingStart();
                }
            };
            v.onplaying = function () {
                if (session === self.session && self.prepared && self.cb && self.cb.onBufferingComplete) {
                    self.cb.onBufferingComplete();
                }
            };
            v.ontimeupdate = function () {
                var t;
                if (session !== self.session || self.pendingSeek) { return; }
                t = (v.currentTime || 0) * 1000;
                if (t !== self.lastTime) {
                    self.lastTime = t;
                    if (self.cb && self.cb.onTime) { self.cb.onTime(t); }
                }
            };
            v.onended = function () {
                if (session !== self.session) { return; }
                self.prepared = false;
                if (self.cb && self.cb.onEnded) { self.cb.onEnded(); }
            };
            v.style.objectFit = (ASPECTS[STV.Player.aspectIdx || 0] || ASPECTS[2]).fit;
            try {
                v.src = url;
                v.load();
            } catch (e) {
                if (self.cb && self.cb.onError) { self.cb.onError(e); }
            }
        },

        play: function () {
            var v = this.el();
            if (!v) { return; }
            try {
                var p = v.play();
                if (p && typeof p.then === 'function') { p.then(null, function () { /* autoplay bloccato */ }); }
            } catch (e) { /* ignore */ }
        },
        pause: function () {
            var v = this.el();
            if (!v) { return; }
            try { v.pause(); } catch (e) { /* ignore */ }
        },
        seekTo: function (ms, done) {
            var v = this.el(), target = ms / 1000, sk, i, ok = false;
            if (!v) {
                if (done) { done('seek'); }
                return;
            }
            if (v.readyState < 1) {
                if (this.pendingSeek && this.pendingSeek.done) {
                    try { this.pendingSeek.done(null, true); } catch (e0) { /* ignore */ }
                }
                this.pendingSeek = { ms: ms, done: done || null };
                return;
            }
            try {
                sk = v.seekable;
                if (sk && typeof sk.length === 'number' && sk.length > 0) {
                    for (i = 0; i < sk.length; i++) {
                        if (target >= sk.start(i) && target <= sk.end(i)) { ok = true; break; }
                    }
                    if (!ok) {
                        if (done) { done('not-seekable'); }
                        return;
                    }
                }
                v.currentTime = target;
                this.lastTime = ms;
                if (done) { done(null); }
            } catch (e) {
                if (done) { done(e || 'seek'); }
            }
        },
        _applyPending: function () {
            var p = this.pendingSeek, v = this.el(), target, sk, i, ok = false;
            if (!p || !v) { return false; }
            this.pendingSeek = null;
            target = p.ms / 1000;
            try {
                sk = v.seekable;
                if (sk && typeof sk.length === 'number' && sk.length > 0) {
                    for (i = 0; i < sk.length; i++) {
                        if (target >= sk.start(i) && target <= sk.end(i)) { ok = true; break; }
                    }
                    if (!ok) {
                        if (p.done) { p.done('not-seekable'); }
                        return false;
                    }
                }
                v.currentTime = target;
                this.lastTime = p.ms;
                if (p.done) { p.done(null); }
                return true;
            } catch (e) {
                if (p.done) { p.done(e || 'seek'); }
                return false;
            }
        },
        getPosition: function () {
            var v = this.el();
            if (!v) { return this.lastTime || 0; }
            return (v.currentTime || 0) * 1000;
        },
        getDuration: function () {
            var v = this.el();
            if (!v) { return 0; }
            return (isFinite(v.duration) && v.duration > 0) ? v.duration * 1000 : 0;
        },
        getTracks: function () { return []; },
        selectTrack: function () { return false; },
        setAspect: function (idx) {
            var v = this.el();
            if (!v) { return; }
            try { v.style.objectFit = (ASPECTS[idx] || ASPECTS[2]).fit; } catch (e) { /* ignore */ }
        },
        resize: function () { /* il video e' gestito via CSS */ },
        release: function () { /* niente piano separato */ },
        close: function (keepSurface) {
            var v = this.el(), p = this.pendingSeek;
            this.session++;
            this.cb = null;
            this.prepared = false;
            this.pendingSeek = null;
            if (p && p.done) { try { p.done('closed', true); } catch (e0) { /* ignore */ } }
            if (!v) { return; }
            v.onloadedmetadata = v.onerror = v.onwaiting = v.onplaying = v.ontimeupdate = v.onended = null;
            try { v.pause(); } catch (e) { /* ignore */ }
            try { v.removeAttribute('src'); v.load(); } catch (e2) { /* ignore */ }
        }
    };

    STV.PlayerEngines = { av: AvEngine, html5: Html5Engine, ASPECTS: ASPECTS };
})(window, document);
