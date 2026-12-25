/* Stream TV - compat.js : compatibilita' runtime Tizen 2.3 / 2.4 (WebKit r152340, TV 2015-2016)
 * e rilevamento funzionalita' per i motori Chromium di Tizen 3.0+.
 * ES5 puro, nessuna dipendenza. Caricato prima degli script dell'app.
 *
 * - Se il motore non supporta le unita' viewport (vh/vw), il CSS usa i ripieghi in px
 *   calcolati su una tela 1920x1080 e questo script scala il body sulla finestra reale
 *   (stesso approccio usato da app Tizen 2.3 in produzione).
 * - Se il motore non supporta object-fit, UI.thumb disegna i loghi con un div a
 *   background-size (contain/cover) invece dell'<img>.
 * - Polyfill minimi: classList.toggle(nome, forza), matches/closest, console.
 */
(function (window, document) {
    'use strict';

    var STV = window.STV = window.STV || {};
    var BASE_W = 1920;
    var BASE_H = 1080;

    /* ?legacy=1 forza il percorso Tizen 2.3 anche su browser moderni (solo per test/diagnostica) */
    var search = '';
    try { search = String(window.location && window.location.search || ''); } catch (e0) { search = ''; }
    var forceLegacy = /[?&]legacy=1(?:&|$)/.test(search);

    /* ------------------------------------------------------------------ *
     *  Rilevamento unita' viewport (vh/vw)
     * ------------------------------------------------------------------ */
    var supportsVh = false;
    try {
        var probe = document.createElement('div');
        probe.style.width = '1vh';
        supportsVh = probe.style.width !== '';
    } catch (e1) { supportsVh = false; }
    if (forceLegacy) { supportsVh = false; }

    /* ------------------------------------------------------------------ *
     *  Rilevamento object-fit
     * ------------------------------------------------------------------ */
    var supportsObjectFit = false;
    try {
        if (window.CSS && window.CSS.supports) {
            supportsObjectFit = window.CSS.supports('object-fit', 'cover');
        }
        if (!supportsObjectFit) {
            var im = document.createElement('img');
            im.style.objectFit = 'cover';
            supportsObjectFit = im.style.objectFit === 'cover';
        }
    } catch (e2) { supportsObjectFit = false; }
    if (forceLegacy) { supportsObjectFit = false; }
    if (!supportsObjectFit && document.documentElement) {
        try {
            document.documentElement.className = (document.documentElement.className ? document.documentElement.className + ' ' : '') + 'senza-object-fit';
        } catch (e3) { /* ignore */ }
    }

    /* ------------------------------------------------------------------ *
     *  Polyfill classList.toggle(nome, forza) (WebKit 2013 ignora il 2o argomento)
     * ------------------------------------------------------------------ */
    (function () {
        var ok = false;
        try {
            var t = document.createElement('div');
            t.classList.add('x');
            t.classList.toggle('x', true);
            ok = t.classList.contains('x');
            t.classList.toggle('x', false);
            ok = ok && !t.classList.contains('x');
        } catch (e4) { ok = false; }
        if (ok) { return; }
        try {
            var proto = window.DOMTokenList && window.DOMTokenList.prototype;
            if (!proto || !proto.toggle) { return; }
            var original = proto.toggle;
            proto.toggle = function (name, force) {
                if (arguments.length < 2) { return original.call(this, name); }
                if (force) { this.add(name); return true; }
                this.remove(name); return false;
            };
        } catch (e5) { /* ignore */ }
    })();

    /* ------------------------------------------------------------------ *
     *  Polyfill minimi DOM
     * ------------------------------------------------------------------ */
    (function () {
        var proto = window.Element && window.Element.prototype;
        if (!proto) { return; }
        try {
            if (!proto.matches) {
                var m = proto.webkitMatchesSelector || proto.mozMatchesSelector || proto.msMatchesSelector || proto.oMatchesSelector;
                if (m) {
                    proto.matches = function (sel) { return m.call(this, sel); };
                }
            }
        } catch (e6) { /* ignore */ }
        try {
            if (!proto.closest) {
                proto.closest = function (sel) {
                    var el = this;
                    while (el && el.nodeType === 1) {
                        if (el.matches && el.matches(sel)) { return el; }
                        el = el.parentNode;
                    }
                    return null;
                };
            }
        } catch (e7) { /* ignore */ }
    })();

    /* console di sicurezza (alcuni firmware vecchi non hanno console.* completi) */
    (function () {
        var c = window.console;
        var methods = ['log', 'warn', 'error', 'info', 'debug'];
        if (!c) {
            c = {};
            window.console = c;
        }
        for (var i = 0; i < methods.length; i++) {
            if (typeof c[methods[i]] !== 'function') {
                c[methods[i]] = function () {};
            }
        }
    })();

    /* ------------------------------------------------------------------ *
     *  Tela 1920x1080 scalata (solo motori senza vh/vw)
     * ------------------------------------------------------------------ */
    var state = { scale: 1, offsetX: 0, offsetY: 0 };

    function adaptCanvas() {
        if (supportsVh) { return; }
        var body = document.body;
        if (!body) { return; }
        var vw = window.innerWidth || document.documentElement.clientWidth || BASE_W;
        var vh = window.innerHeight || document.documentElement.clientHeight || BASE_H;
        var s = Math.min(vw / BASE_W, vh / BASE_H);
        if (!isFinite(s) || s <= 0) { s = 1; }
        var sx = Math.round((vw - BASE_W * s) / 2);
        var sy = Math.round((vh - BASE_H * s) / 2);
        if (sx < 0) { sx = 0; }
        if (sy < 0) { sy = 0; }
        state.scale = s;
        state.offsetX = sx;
        state.offsetY = sy;
        if (STV.Compat && STV.Compat.canvas) {
            STV.Compat.canvas.scale = s;
            STV.Compat.canvas.offsetX = sx;
            STV.Compat.canvas.offsetY = sy;
        }
        var st = body.style;
        st.position = 'absolute';
        st.left = sx + 'px';
        st.top = sy + 'px';
        st.width = BASE_W + 'px';
        st.height = BASE_H + 'px';
        st.margin = '0';
        st.padding = '0';
        st.webkitTransformOrigin = '0 0';
        st.transformOrigin = '0 0';
        st.msTransformOrigin = '0 0';
        if (s === 1) {
            st.webkitTransform = 'none';
            st.transform = 'none';
            st.msTransform = 'none';
        } else {
            st.webkitTransform = 'scale(' + s + ')';
            st.transform = 'scale(' + s + ')';
            st.msTransform = 'scale(' + s + ')';
        }
        try {
            document.documentElement.style.overflow = 'hidden';
            var html = document.documentElement;
            if (!/(^|\s)legacy-canvas(\s|$)/.test(html.className || '')) {
                html.className = (html.className ? html.className + ' ' : '') + 'legacy-canvas';
            }
        } catch (e8) { /* ignore */ }
    }

    var Compat = STV.Compat = {
        supportsVh: supportsVh,
        supportsObjectFit: supportsObjectFit,
        noVh: !supportsVh,
        noObjectFit: !supportsObjectFit,
        forcedLegacy: forceLegacy,
        canvas: state,
        adapt: adaptCanvas
    };

    adaptCanvas();
    if (document.addEventListener) {
        document.addEventListener('DOMContentLoaded', adaptCanvas, false);
    }
    if (window.addEventListener) {
        window.addEventListener('resize', adaptCanvas, false);
        window.addEventListener('orientationchange', adaptCanvas, false);
    }
    window.setTimeout(adaptCanvas, 0);
    window.setTimeout(adaptCanvas, 300);
    window.setTimeout(adaptCanvas, 1200);
})(window, document);
