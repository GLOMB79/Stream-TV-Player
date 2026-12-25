/* Stream TV - core.js
 * Utility, eventi, storage e gestione focus spaziale (TV remote).
 * Sintassi ES5 per compatibilita Tizen 2.3 (TV Samsung 2015+).
 */
(function (window, document) {
    'use strict';

    var STV = window.STV = window.STV || {};

    /* ------------------------------------------------------------------ *
     *  KEY CODES
     * ------------------------------------------------------------------ */
    STV.KEY = {
        LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, SPACE: 32, ESC: 27,
        BACK: 10009, BACK_OLD: 461, BACKSPACE: 8,
        PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412, PLAYPAUSE: 10252,
        RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
        INFO: 457, GUIDE: 458, TOOLS: 459, MENU: 462, EXIT: 10182,
        CHUP: 427, CHDOWN: 428,
        NUM0: 48, NUM9: 57, NUM0_PAD: 96, NUM9_PAD: 105
    };

    /* ------------------------------------------------------------------ *
     *  UTIL
     * ------------------------------------------------------------------ */
    function pad2(n) { return (n < 10 ? '0' : '') + n; }

    function escapeHtml(s) {
        if (s === null || s === undefined) { return ''; }
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function decodeEntities(s) {
        if (s === null || s === undefined) { return ''; }
        return String(s)
            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&apos;/g, "'")
            .replace(/&nbsp;/g, ' ')
            .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
            .replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(parseInt(d, 10)); });
    }

    function stripTags(s) {
        return String(s === null || s === undefined ? '' : s).replace(/<[^>]*>/g, ' ');
    }

    function cleanText(s) {
        return decodeEntities(stripTags(s)).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    }

    /* secondi -> "h:mm:ss" oppure "m:ss" */
    function formatTime(sec) {
        sec = Math.max(0, Math.floor(Number(sec) || 0));
        var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
        if (h > 0) { return h + ':' + pad2(m) + ':' + pad2(s); }
        return m + ':' + pad2(s);
    }

    /* secondi -> "1h 32m" / "45m" */
    function formatDuration(sec) {
        sec = Math.max(0, Math.floor(Number(sec) || 0));
        if (!sec) { return ''; }
        var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
        if (m === 60) { h += 1; m = 0; }
        if (h > 0) { return h + 'h' + (m > 0 ? ' ' + pad2(m) + 'm' : ''); }
        return m + 'm';
    }

    /* "01:32:10" / "92 min" / "5400" -> secondi */
    function parseDurationToSec(val) {
        if (val === null || val === undefined) { return 0; }
        if (typeof val === 'number') { return val > 100000 ? Math.round(val / 1000) : Math.round(val); }
        var s = String(val).replace(/^\s+|\s+$/g, '');
        var m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
        if (m) {
            if (m[3] !== undefined) { return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10); }
            return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
        }
        m = s.match(/^(\d+(?:[.,]\d+)?)\s*(min|m|h|sec|s)?/i);
        if (m) {
            var n = parseFloat(String(m[1]).replace(',', '.'));
            var u = (m[2] || 'min').toLowerCase();
            if (u === 'h') { return Math.round(n * 3600); }
            if (u === 's' || u === 'sec') { return Math.round(n); }
            return Math.round(n * 60);
        }
        return 0;
    }

    function formatClock(date) {
        date = date || new Date();
        return pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    }

    function formatDateIt(ts) {
        if (!ts) { return ''; }
        var d = new Date(Number(ts) * 1000);
        if (isNaN(d.getTime())) { return ''; }
        return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
    }

    function formatDateTimeIt(ts) {
        if (!ts) { return ''; }
        var d = new Date(Number(ts) * 1000);
        if (isNaN(d.getTime())) { return ''; }
        return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    /* "YYYY-MM-DD HH:MM:SS" (orario server) -> epoch ms locale */
    function parseServerDate(str) {
        if (!str) { return 0; }
        var m = String(str).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
        if (!m) { return 0; }
        return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
    }

    function clamp(v, min, max) { return v < min ? min : (v > max ? max : v); }

    function trim(s) { return String(s === null || s === undefined ? '' : s).replace(/^\s+|\s+$/g, ''); }

    function normalizeHost(host) {
        host = trim(host);
        if (!host) { return ''; }
        if (!/^https?:\/\//i.test(host)) { host = 'http://' + host; }
        return host.replace(/\/+$/, '');
    }

    function getParam(url, name) {
        var m = String(url).match(new RegExp('[?&]' + name + '=([^&#]*)'));
        return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
    }

    function hashStr(str) {
        var h = 5381, i;
        str = String(str);
        for (i = 0; i < str.length; i++) { h = ((h << 5) + h + str.charCodeAt(i)) | 0; }
        return Math.abs(h).toString(36);
    }

    function uid(prefix) {
        return (prefix || 'id') + '_' + Date.now().toString(36) + Math.floor(Math.random() * 100000).toString(36);
    }

    function matches(el, selector) {
        var fn = el.matches || el.webkitMatchesSelector || el.msMatchesSelector || el.mozMatchesSelector;
        return fn ? fn.call(el, selector) : false;
    }

    function closest(el, selector) {
        while (el && el.nodeType === 1) {
            if (matches(el, selector)) { return el; }
            el = el.parentNode;
        }
        return null;
    }

    function debounce(fn, ms) {
        var t = null;
        return function () {
            var self = this, args = arguments;
            if (t) { clearTimeout(t); }
            t = setTimeout(function () { t = null; fn.apply(self, args); }, ms);
        };
    }

    /* base64 -> testo utf-8 (senza dipendenze) */
    function b64ToUtf8(bin) {
        try {
            return decodeURIComponent(escape(bin));
        } catch (e) { return bin; }
    }

    function looksLikeBase64(s) {
        return typeof s === 'string' && s.length >= 4 && s.length % 4 === 0 && /^[A-Za-z0-9+\/]+={0,2}$/.test(s);
    }

    /* Xtream a volte restituisce titoli/descrizioni EPG in base64 */
    function decodeMaybeBase64(raw) {
        if (raw === null || raw === undefined) { return ''; }
        var s = String(raw);
        if (!looksLikeBase64(s)) { return s; }
        var dec;
        try { dec = b64ToUtf8(window.atob(s)); } catch (e) { return s; }
        if (!dec) { return s; }
        if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(dec)) { return s; }
        if (!(s.indexOf('=') !== -1 || /[A-Za-z0-9\u00c0-\u024f\u0400-\u04ff\u4e00-\u9fff]{3,}/.test(dec))) { return s; }
        return dec;
    }

    STV.Util = {
        pad2: pad2,
        escapeHtml: escapeHtml,
        decodeEntities: decodeEntities,
        stripTags: stripTags,
        cleanText: cleanText,
        formatTime: formatTime,
        formatDuration: formatDuration,
        parseDurationToSec: parseDurationToSec,
        formatClock: formatClock,
        formatDateIt: formatDateIt,
        formatDateTimeIt: formatDateTimeIt,
        parseServerDate: parseServerDate,
        clamp: clamp,
        trim: trim,
        normalizeHost: normalizeHost,
        getParam: getParam,
        hashStr: hashStr,
        uid: uid,
        closest: closest,
        matches: matches,
        debounce: debounce,
        decodeMaybeBase64: decodeMaybeBase64,
        b64ToUtf8: b64ToUtf8
    };

    /* ------------------------------------------------------------------ *
     *  EVENTS
     * ------------------------------------------------------------------ */
    STV.Events = {
        _h: {},
        on: function (name, fn) {
            if (!this._h[name]) { this._h[name] = []; }
            this._h[name].push(fn);
        },
        off: function (name, fn) {
            var a = this._h[name], i;
            if (!a) { return; }
            for (i = a.length - 1; i >= 0; i--) { if (a[i] === fn) { a.splice(i, 1); } }
        },
        emit: function (name) {
            var a = this._h[name], args, i;
            if (!a) { return; }
            args = Array.prototype.slice.call(arguments, 1);
            for (i = 0; i < a.length; i++) {
                try { a[i].apply(null, args); } catch (e) { if (window.console) { console.error(e); } }
            }
        }
    };

    /* ------------------------------------------------------------------ *
     *  STORAGE (localStorage JSON)
     * ------------------------------------------------------------------ */
    STV.Storage = {
        prefix: 'stv_',
        get: function (key, def) {
            try {
                var raw = window.localStorage.getItem(this.prefix + key);
                if (raw === null || raw === undefined) { return def; }
                return JSON.parse(raw);
            } catch (e) { return def; }
        },
        set: function (key, val) {
            try {
                window.localStorage.setItem(this.prefix + key, JSON.stringify(val));
                return true;
            } catch (e) { return false; }
        },
        remove: function (key) {
            try { window.localStorage.removeItem(this.prefix + key); } catch (e) { /* ignore */ }
        }
    };

    /* ------------------------------------------------------------------ *
     *  FOCUS MANAGER (navigazione spaziale con telecomando)
     * ------------------------------------------------------------------ */
    var LP_DELAY = 650; /* pressione lunga OK / mouse / touch (ms) */

    var Focus = {
        current: null,
        roots: [],
        afterFocus: null,
        onKey: null,      /* handler globale prioritario (player) */
        viewKey: null,    /* handler della vista attiva (tasti colorati, info...) */
        viewLongPress: null, /* handler pressione lunga OK sulle card (preferiti) */
        _lp: null,

        init: function () {
            var self = this;
            document.addEventListener('keydown', function (e) { self._onKeyDown(e); }, false);
            document.addEventListener('keyup', function (e) { self._onKeyUp(e); }, false);
            document.addEventListener('mouseover', function (e) { self._onMouseOver(e); }, false);
            document.addEventListener('mousedown', function (e) { self._onMouseOver(e); }, false);
            window.addEventListener('blur', function () { self._cancelLongPress(); }, false);
        },

        /* pressione lunga OK/Enter: attende il rilascio per distinguerla dal click */
        _cancelLongPress: function () {
            var lp = this._lp;
            if (lp && lp.timer) { clearTimeout(lp.timer); }
            this._lp = null;
        },

        _startLongPress: function (el) {
            var self = this, lp;
            this._cancelLongPress();
            lp = { el: el, timer: null, fired: false };
            lp.timer = setTimeout(function () {
                lp.timer = null;
                if (self._lp !== lp) { return; }
                lp.fired = true;
                if (typeof self.viewLongPress === 'function' && document.body.contains(el) && self.rootEl().contains(el)) {
                    try { self.viewLongPress(el); } catch (e) { if (window.console) { console.error(e); } }
                }
            }, LP_DELAY);
            this._lp = lp;
        },

        _onKeyUp: function (e) {
            var code = e.keyCode || e.which;
            if (code !== 13) { return; }
            var lp = this._lp;
            if (!lp) { return; }
            this._lp = null;
            if (lp.timer) { clearTimeout(lp.timer); }
            if (e.preventDefault) { e.preventDefault(); }
            if (e.stopPropagation) { e.stopPropagation(); }
            if (!lp.fired && this.current === lp.el && document.body.contains(lp.el) && this.visible(lp.el)) {
                this.activate();
            }
        },

        /* ---------- roots ---------- */
        rootEl: function () {
            return this.roots.length ? this.roots[this.roots.length - 1].el : document.body;
        },

        hasRoot: function (el) {
            var i;
            for (i = 0; i < this.roots.length; i++) { if (this.roots[i].el === el) { return true; } }
            return false;
        },

        setRoot: function (el) {
            this.blur();
            this.roots = [{ el: el, onPop: null, prev: null }];
            this.current = null;
        },

        pushRoot: function (el, onPop) {
            var prev = this.current;
            if (prev) { prev.classList.remove('focused'); }
            this._cancelLongPress();
            this._blurActive();
            this.roots.push({ el: el, onPop: onPop || null, prev: prev });
            this.current = null;
        },

        popRoot: function () {
            if (this.roots.length <= 1) { return; }
            if (this.current) { this.current.classList.remove('focused'); }
            this.current = null;
            this._cancelLongPress();
            var r = this.roots.pop();
            var prev = r ? r.prev : null;
            if (prev && document.body.contains(prev) && this.visible(prev) && this.rootEl().contains(prev)) {
                this.set(prev, true);
            } else {
                this.focusFirst();
            }
        },

        /* ---------- visibilita ---------- */
        visible: function (el) {
            if (!el || !el.getBoundingClientRect) { return false; }
            var r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) { return false; }
            var cs = window.getComputedStyle(el);
            if (cs.visibility === 'hidden' || cs.display === 'none') { return false; }
            return true;
        },

        isDisabled: function (el) {
            return !!(el.disabled || el.getAttribute('data-disabled') === '1' || (el.classList && el.classList.contains('is-disabled')));
        },

        candidates: function () {
            var root = this.rootEl();
            if (!root) { return []; }
            var nodes = root.querySelectorAll('.focusable');
            var out = [], i, n;
            for (i = 0; i < nodes.length; i++) {
                n = nodes[i];
                if (this.isDisabled(n)) { continue; }
                if (this.visible(n)) { out.push(n); }
            }
            return out;
        },

        /* ---------- set / blur ---------- */
        _nativeFocus: function (el) {
            var tag = (el.tagName || '').toUpperCase();
            try {
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
                    if (document.activeElement !== el) { el.focus(); }
                } else if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) {
                    document.activeElement.blur();
                }
            } catch (e) { /* ignore */ }
        },

        /* se un input nativo ha il focus (tastiera di sistema), toglierlo senza toccare altro */
        _blurActive: function (keepEl) {
            try {
                var ae = document.activeElement;
                if (!ae || ae === document.body || ae === keepEl) { return; }
                var tag = (ae.tagName || '').toUpperCase();
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { ae.blur(); }
            } catch (e) { /* ignore */ }
        },

        set: function (el, fromMouse) {
            if (!el) { return; }
            if (!this.visible(el)) { return; }
            var root = this.rootEl();
            if (root && root !== el && !root.contains(el)) { return; }
            if (this.current === el) {
                if (!fromMouse) { this._nativeFocus(el); }
                return;
            }
            if (this.current) { this.current.classList.remove('focused'); }
            this.current = el;
            el.classList.add('focused');
            if (!fromMouse) { this._nativeFocus(el); }
            else { this._blurActive(el); }
            this.scrollIntoView(el);
            if (this.afterFocus) {
                try { this.afterFocus(el); } catch (e) { if (window.console) { console.error(e); } }
            }
        },

        blur: function () {
            if (this.current) { this.current.classList.remove('focused'); }
            this.current = null;
            this._blurActive();
            this._cancelLongPress();
        },

        focusFirst: function () {
            var c = this.candidates();
            if (c.length) { this.set(c[0], true); }
        },

        /* ripristina un elemento salvato, altrimenti focusFirst */
        restore: function (el) {
            if (el && document.body.contains(el) && this.visible(el) && this.rootEl().contains(el)) {
                this.set(el, true);
                return true;
            }
            this.focusFirst();
            return false;
        },

        ensureCurrent: function () {
            if (this.current) {
                if (!document.body.contains(this.current) || !this.visible(this.current) || !this.rootEl().contains(this.current)) {
                    if (this.current) { this.current.classList.remove('focused'); }
                    this.current = null;
                }
            }
            return this.current;
        },

        /* ---------- scroll nel contenitore ---------- */
        scrollIntoView: function (el) {
            var node = el.parentNode;
            /* su Tizen 2.3 il body e' una tela 1920x1080 scalata: riporta le misure al layout */
            var sc = (STV.Compat && STV.Compat.noVh && STV.Compat.canvas && STV.Compat.canvas.scale) || 1;
            var padY = Math.max(14, Math.round((window.innerHeight / sc) * 0.03));
            var padX = Math.max(14, Math.round((window.innerWidth / sc) * 0.015));
            var cs, r, nr;
            while (node && node.nodeType === 1 && node !== document.body && node !== document.documentElement) {
                cs = window.getComputedStyle(node);
                r = el.getBoundingClientRect();
                if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll' || cs.overflowY === 'overlay') && node.scrollHeight > node.clientHeight + 2) {
                    nr = node.getBoundingClientRect();
                    if (r.top < nr.top + padY * sc) {
                        node.scrollTop -= ((nr.top - r.top) / sc + padY);
                    } else if (r.bottom > nr.bottom - padY * sc) {
                        node.scrollTop += ((r.bottom - nr.bottom) / sc + padY);
                    }
                }
                if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.overflowX === 'overlay') && node.scrollWidth > node.clientWidth + 2) {
                    r = el.getBoundingClientRect();
                    nr = node.getBoundingClientRect();
                    if (r.left < nr.left + padX * sc) {
                        node.scrollLeft -= ((nr.left - r.left) / sc + padX);
                    } else if (r.right > nr.right - padX * sc) {
                        node.scrollLeft += ((r.right - nr.right) / sc + padX);
                    }
                }
                node = node.parentNode;
            }
        },

        /* ---------- navigazione spaziale ---------- */
        move: function (dir) {
            var cur = this.ensureCurrent();
            if (!cur) { this.focusFirst(); return; }
            /* collegamento esplicito (es. dalla topbar verso Cerca) */
            var explicit = cur.getAttribute('data-nav-' + dir);
            if (explicit) {
                var rootNav = this.rootEl();
                var target = rootNav ? rootNav.querySelector(explicit) : null;
                if (target && target !== cur && this.visible(target) && !this.isDisabled(target)) {
                    this.set(target, false);
                    return;
                }
            }
            var cr = cur.getBoundingClientRect();
            var ccx = cr.left + cr.width / 2, ccy = cr.top + cr.height / 2;
            var cands = this.candidates();
            var best = null, bestScore = Infinity, i, c, r, cx, cy, primary, secondary, score;
            for (i = 0; i < cands.length; i++) {
                c = cands[i];
                if (c === cur) { continue; }
                r = c.getBoundingClientRect();
                cx = r.left + r.width / 2;
                cy = r.top + r.height / 2;
                if (dir === 'left' || dir === 'right') {
                    if (dir === 'left' ? cx >= ccx - 3 : cx <= ccx + 3) { continue; }
                    primary = Math.abs(ccx - cx);
                    secondary = Math.abs(ccy - cy);
                } else {
                    if (dir === 'up' ? cy >= ccy - 3 : cy <= ccy + 3) { continue; }
                    primary = Math.abs(ccy - cy);
                    secondary = Math.abs(ccx - cx);
                }
                score = primary + secondary * 4;
                if (score < bestScore - 0.01) { bestScore = score; best = c; }
            }
            if (best) { this.set(best, false); }
        },

        activate: function () {
            var el = this.ensureCurrent();
            if (!el) { this.focusFirst(); return; }
            if (this.isDisabled(el)) { return; }
            var tag = (el.tagName || '').toUpperCase();
            if (tag === 'INPUT' || tag === 'TEXTAREA') {
                if (typeof el.__onEnter === 'function') { el.__onEnter(); }
                return;
            }
            try { el.click(); } catch (e) { if (window.console) { console.error(e); } }
        },

        back: function () {
            var top = this.roots[this.roots.length - 1];
            if (this.roots.length > 1) {
                if (top && typeof top.onPop === 'function') { top.onPop(); }
                else { this.popRoot(); }
                return;
            }
            if (top && typeof top.onPop === 'function') { top.onPop(); return; }
            if (STV.Router && STV.Router.handleBack) { STV.Router.handleBack(); }
        },

        /* ---------- eventi DOM ---------- */
        _onMouseOver: function (e) {
            var el = closest(e.target, '.focusable');
            if (!el) { return; }
            if (this.isDisabled(el)) { return; }
            var root = this.rootEl();
            if (root && root !== el && !root.contains(el)) { return; }
            if (el !== this.current) { this.set(el, true); }
        },

        _onKeyDown: function (e) {
            var code = e.keyCode || e.which;
            var K = STV.KEY;
            /* tasti modificatori puri */
            if (code === 16 || code === 17 || code === 18 || code === 91 || code === 93) { return; }
            var tgt = e.target || {};
            var ttag = (tgt.tagName || '').toUpperCase();
            /* Backspace dentro un campo di testo: modifica il testo, non naviga indietro */
            if (code === K.BACKSPACE && (ttag === 'INPUT' || ttag === 'TEXTAREA')) { return; }
            /* un qualsiasi altro tasto annulla una pressione lunga in attesa */
            if (this._lp && code !== K.ENTER) { this._cancelLongPress(); }

            if (this.onKey) {
                var consumed = false;
                try { consumed = this.onKey(code, e); } catch (err) { if (window.console) { console.error(err); } }
                if (consumed) { e.preventDefault(); e.stopPropagation(); return; }
            }
            if (this.viewKey && this.roots.length <= 1) {
                var vc = false;
                try { vc = this.viewKey(code, e); } catch (err2) { if (window.console) { console.error(err2); } }
                if (vc) { e.preventDefault(); e.stopPropagation(); return; }
            }

            switch (code) {
                case K.LEFT:
                case K.UP:
                case K.RIGHT:
                case K.DOWN:
                    e.preventDefault(); e.stopPropagation();
                    this.move(code === K.LEFT ? 'left' : code === K.RIGHT ? 'right' : code === K.UP ? 'up' : 'down');
                    return;
                case K.ENTER:
                    e.preventDefault(); e.stopPropagation();
                    if (this._lp) { return; /* pressione gia' in corso o gia' scattata: ignora i repeat */ }
                    if (e.repeat) { return; }
                    if (typeof this.viewLongPress === 'function') {
                        var curCard = this.ensureCurrent();
                        if (curCard && !this.isDisabled(curCard) && curCard.getAttribute && curCard.getAttribute('data-longpress') === 'fav') {
                            this._startLongPress(curCard);
                            return;
                        }
                    }
                    this.activate();
                    return;
                case K.BACK:
                case K.BACK_OLD:
                case K.BACKSPACE:
                case K.ESC:
                    e.preventDefault(); e.stopPropagation();
                    if (e.repeat) { return; }
                    this.back();
                    return;
                case K.SPACE:
                    var tag = ((e.target && e.target.tagName) || '').toUpperCase();
                    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
                        e.preventDefault(); e.stopPropagation();
                        if (!e.repeat) { this.activate(); }
                    }
                    return;
            }
        }
    };

    /* ------------------------------------------------------------------ *
     *  LONG PRESS (mouse / touch) -> preferiti
     *  Per il telecomando la pressione lunga di OK e' gestita da Focus.
     * ------------------------------------------------------------------ */
    STV.LongPress = {
        DELAY: LP_DELAY,
        bind: function (root, selector, onFire) {
            var timer = null, target = null, fired = false, sx = 0, sy = 0;
            var suppressEl = null, suppressUntil = 0;

            function cancel() {
                if (timer) { clearTimeout(timer); timer = null; }
                target = null;
            }
            function move(x, y) {
                if (target && (Math.abs(x - sx) > 14 || Math.abs(y - sy) > 14)) { cancel(); }
            }
            function start(el, x, y) {
                cancel();
                fired = false;
                target = el; sx = x; sy = y;
                timer = setTimeout(function () {
                    timer = null;
                    if (!target || !root.contains(target)) { target = null; return; }
                    fired = true;
                    suppressEl = target;
                    suppressUntil = Date.now() + 900;
                    try { onFire(target); } catch (e) { if (window.console) { console.error(e); } }
                }, LP_DELAY);
            }
            function down(e) {
                if (e.button !== undefined && e.button !== 0) { return; }
                var el = closest(e.target, selector);
                if (!el || !root.contains(el)) { return; }
                start(el, e.clientX || 0, e.clientY || 0);
            }
            function touchStart(e) {
                var t = e.touches && e.touches[0];
                if (!t) { return; }
                var el = closest(e.target, selector);
                if (!el || !root.contains(el)) { return; }
                start(el, t.clientX, t.clientY);
            }
            function touchMove(e) {
                var t = e.touches && e.touches[0];
                if (t) { move(t.clientX, t.clientY); }
            }
            root.addEventListener('mousedown', down, false);
            root.addEventListener('mousemove', function (e) { move(e.clientX, e.clientY); }, false);
            root.addEventListener('mouseup', cancel, false);
            root.addEventListener('mouseleave', cancel, false);
            root.addEventListener('touchstart', touchStart, false);
            root.addEventListener('touchmove', touchMove, false);
            root.addEventListener('touchend', cancel, false);
            root.addEventListener('touchcancel', cancel, false);

            return {
                cancel: cancel,
                /* true se il click che segue e' quello generato dalla pressione lunga */
                consumeClick: function (el) {
                    if (suppressEl && el && (suppressEl === el || suppressEl.contains(el) || el.contains(suppressEl)) && Date.now() < suppressUntil) {
                        suppressEl = null; suppressUntil = 0;
                        return true;
                    }
                    suppressEl = null; suppressUntil = 0;
                    return false;
                }
            };
        }
    };

    STV.Focus = Focus;

})(window, document);
