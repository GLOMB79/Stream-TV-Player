/* Stream TV - views/search.js : ricerca globale (Live / Film / Serie TV) con campo nativo e tastiera di sistema Tizen */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Store = STV.Store, Data = STV.Data, UI = STV.UI, Player = STV.Player, KEY = STV.KEY;
    var esc = U.escapeHtml;

    var ACCENTS = { '\u00e0': 'a', '\u00e1': 'a', '\u00e2': 'a', '\u00e3': 'a', '\u00e4': 'a', '\u00e5': 'a', '\u00e8': 'e', '\u00e9': 'e', '\u00ea': 'e', '\u00eb': 'e', '\u00ec': 'i', '\u00ed': 'i', '\u00ee': 'i', '\u00ef': 'i', '\u00f2': 'o', '\u00f3': 'o', '\u00f4': 'o', '\u00f5': 'o', '\u00f6': 'o', '\u00f9': 'u', '\u00fa': 'u', '\u00fb': 'u', '\u00fc': 'u', '\u00e7': 'c', '\u00f1': 'n', '\u00fd': 'y' };
    var LIMIT = 40;
    var KIND_ORDER = ['live', 'movies', 'series'];
    var KIND_TITLES = { live: 'Canali Live', movies: 'Film', series: 'Serie TV' };
    var KIND_ICONS = { live: 'tv', movies: 'film', series: 'series' };

    function norm(s) {
        s = String(s === null || s === undefined ? '' : s).toLowerCase();
        var out = '', i, ch;
        for (i = 0; i < s.length; i++) {
            ch = s.charAt(i);
            out += ACCENTS[ch] || ch;
        }
        return out;
    }

    function countFmt(n) {
        return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }

    function SearchView() {
        this.el = document.createElement('div');
        this.el.className = 'view search-view view-hidden';
        this.activeNav = 'search';
        this.built = false;
        this.started = false;
        this.query = '';
        this.lists = { live: null, movies: null, series: null };
        this.loading = { live: false, movies: false, series: false };
        this.failed = { live: false, movies: false, series: false };
        this.results = { live: [], movies: [], series: [] };
        this.totals = { live: 0, movies: 0, series: 0 };
        this.listening = false;
        var self = this;
        this._onClick = function (e) { self.onClick(e); };
        this._onParental = function () {
            self.lists = { live: null, movies: null, series: null };
            self.failed = { live: false, movies: false, series: false };
            if (!self.started) { return; }
            self.ensureData();
            if (self.query) { self.renderResults(); } else { self.renderMeta(); }
        };
    }
    var SP = SearchView.prototype;

    SP.build = function () {
        this.el.innerHTML =
            '<div class="search-wrap">' +
                '<div class="search-head">' +
                    '<div class="search-box" data-act="openkbd">' +
                        '<span class="search-box-ico">' + Icons.get('search') + '</span>' +
                        '<input id="sr-input" class="search-input focusable" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"' +
                            ' placeholder="Cerca canali, film e serie TV..." aria-label="Cerca nel catalogo">' +
                        '<span class="search-box-btn">' + Icons.get('keyboard') + '<span>Scrivi</span></span>' +
                    '</div>' +
                '</div>' +
                '<div class="search-meta" id="sr-meta"></div>' +
                '<div class="search-results scroll-y" id="sr-results"></div>' +
            '</div>';
        this.el.addEventListener('click', this._onClick);
        this.els = {
            box: this.el.querySelector('.search-box'),
            input: this.el.querySelector('#sr-input'),
            meta: this.el.querySelector('#sr-meta'),
            results: this.el.querySelector('#sr-results')
        };
        var self = this, inp = this.els.input;
        inp.addEventListener('input', function () {
            if (!self.started) { return; }
            self.query = inp.value;
            self.renderResults();
        });
        inp.addEventListener('focus', function () {
            if (self.els) { self.els.box.classList.add('focused'); }
        });
        inp.addEventListener('blur', function () {
            if (self.els && Focus.current !== inp) { self.els.box.classList.remove('focused'); }
        });
        inp.__onEnter = function () { self.onInputEnter(); };
        this._lp = STV.LongPress.bind(this.el, '.card', function (card) { self.handleLongPress(card); });
        this.built = true;
    };

    /* ---------------- DATI ---------------- */
    SP.ensureData = function () {
        var self = this, i, kind;
        for (i = 0; i < KIND_ORDER.length; i++) {
            kind = KIND_ORDER[i];
            if (this.lists[kind] || this.loading[kind] || this.failed[kind]) { continue; }
            this.loading[kind] = true;
            this._loadKind(kind);
        }
        this.renderMeta();
    };

    SP._loadKind = function (kind) {
        var self = this;
        Data.loadAll(kind, function (err, list) {
            self.loading[kind] = false;
            if (err) {
                self.failed[kind] = true;
            } else {
                self.lists[kind] = Data.filterItems(kind, list || []);
            }
            if (!self.started) { return; }
            if (self.query) { self.renderResults(); }
            self.renderMeta();
        });
    };

    SP.anyLoading = function () {
        return this.loading.live || this.loading.movies || this.loading.series;
    };

    SP.allFailed = function () {
        return this.failed.live && this.failed.movies && this.failed.series && !this.lists.live && !this.lists.movies && !this.lists.series;
    };

    /* ---------------- RICERCA ---------------- */
    SP.compute = function () {
        var q = U.trim(this.query);
        this.results = { live: [], movies: [], series: [] };
        this.totals = { live: 0, movies: 0, series: 0 };
        if (!q) { return; }
        var tokens = norm(q).split(/\s+/), ti, i, kind, list, item, hay, ok, k;
        for (k = 0; k < KIND_ORDER.length; k++) {
            kind = KIND_ORDER[k];
            list = this.lists[kind];
            if (!list) { continue; }
            for (i = 0; i < list.length; i++) {
                item = list[i];
                if (Data.isItemBlocked(kind, item)) { continue; }
                hay = norm(item.name || '');
                ok = true;
                for (ti = 0; ti < tokens.length; ti++) {
                    if (tokens[ti] && hay.indexOf(tokens[ti]) === -1) { ok = false; break; }
                }
                if (ok) {
                    this.totals[kind]++;
                    if (this.results[kind].length < LIMIT) { this.results[kind].push(item); }
                }
            }
        }
    };

    /* ---------------- RENDER ---------------- */
    SP.cardHtml = function (kind, item, idx) {
        var fav = Store.isFav(kind, item.id);
        var badge = '', thumbCls = kind === 'live' ? 'thumb-16x9' : 'thumb-2x3';
        if (kind !== 'live' && item.rating) {
            badge += '<span class="thumb-rating">' + Icons.get('starFill') + '<span>' + esc(item.rating) + '</span></span>';
        }
        badge += '<span class="thumb-fav' + (fav ? ' on' : '') + '">' + Icons.get('starFill') + '</span>';
        var fallback = kind === 'live' ? 'tv' : (kind === 'movies' ? 'film' : 'series');
        var thumb = UI.thumb({ icon: item.icon || '', name: item.name || '', cls: thumbCls, fallbackIcon: fallback, badgeHtml: badge, fit: kind === 'live' ? 'contain' : 'cover' });
        return '<div class="card card-' + kind + ' focusable" role="button" data-kind="' + kind + '" data-idx="' + idx + '" data-longpress="fav">' +
            '<div class="card-inner">' + thumb +
            (kind === 'live' ? '' : '<div class="card-name">' + esc(item.name || '') + '</div>') +
            '</div></div>';
    };

    SP.renderBox = function () {
        if (!this.els || !this.els.input) { return; }
        /* aggiorna il campo solo se il valore differisce (non disturba il cursore mentre si digita) */
        if (this.els.input.value !== this.query) { this.els.input.value = this.query; }
    };

    SP.renderMeta = function () {
        if (!this.els) { return; }
        var q = U.trim(this.query), h = '';
        if (q) {
            var total = this.totals.live + this.totals.movies + this.totals.series;
            h = '<span class="sr-meta-main">' + Icons.get('search') + '<span>' + total + (total === 1 ? ' risultato' : ' risultati') + ' per &ldquo;' + esc(q) + '&rdquo;</span></span>';
            if (this.anyLoading()) { h += '<span class="sr-meta-load">' + UI.spinner('Ricerca nel catalogo...') + '</span>'; }
        } else {
            if (this.anyLoading()) {
                h = '<span class="sr-meta-main">' + UI.spinner('Caricamento catalogo...') + '</span>';
            } else if (this.allFailed()) {
                h = '<span class="sr-meta-main sr-meta-err">' + Icons.get('info') + '<span>Catalogo non disponibile al momento.</span></span>';
            } else {
                h = '<span class="sr-meta-main">' + Icons.get('list') + '<span>Catalogo pronto: ' +
                    countFmt((this.lists.live || []).length) + ' canali · ' +
                    countFmt((this.lists.movies || []).length) + ' film · ' +
                    countFmt((this.lists.series || []).length) + ' serie TV</span></span>';
            }
        }
        this.els.meta.innerHTML = h;
    };

    SP.renderResults = function () {
        if (!this.els) { return; }
        var q = U.trim(this.query);
        this.compute();
        this.renderBox();
        this.renderMeta();
        if (!q) {
            this.els.results.innerHTML = '<div class="search-intro">' +
                '<div class="search-intro-ico">' + Icons.get('search') + '</div>' +
                '<div class="search-intro-title">Cerca in tutto il catalogo</div>' +
                '<div class="search-intro-text">Premi <b>OK</b> sul campo di ricerca: si apre la <b>tastiera di sistema</b> della TV. Scrivi il nome di un canale, un film o una serie TV: i risultati si aggiornano mentre scrivi.</div>' +
                '<div class="search-intro-tags"><span>' + Icons.get('tv') + 'Live</span><span>' + Icons.get('film') + 'Film</span><span>' + Icons.get('series') + 'Serie TV</span></div>' +
                '</div>';
            return;
        }
        var h = '', k, kind, list, i, total = 0;
        for (k = 0; k < KIND_ORDER.length; k++) {
            kind = KIND_ORDER[k];
            list = this.results[kind];
            total += this.totals[kind];
            if (!list.length) { continue; }
            h += '<div class="sr-section">' +
                '<div class="sr-sec-head"><span class="sr-sec-title">' + Icons.get(KIND_ICONS[kind]) + '<span>' + KIND_TITLES[kind] + '</span></span>' +
                '<span class="sr-sec-count">' + this.totals[kind] + (this.totals[kind] === 1 ? ' risultato' : ' risultati') +
                (this.totals[kind] > list.length ? ' · primi ' + list.length : '') + '</span></div>' +
                '<div class="grid search-grid">';
            for (i = 0; i < list.length; i++) { h += this.cardHtml(kind, list[i], i); }
            h += '</div></div>';
        }
        if (!total) {
            if (this.anyLoading()) {
                h = '<div class="search-loading">' + UI.spinner('Ricerca in corso nel catalogo...') + '</div>';
            } else {
                h = UI.empty('search', 'Nessun risultato', 'Nessun contenuto corrisponde a "' + q + '". Prova con un altro termine o controlla l\'ortografia.');
            }
        } else if (this.anyLoading()) {
            h += '<div class="search-loading">' + UI.spinner('Caricamento delle altre sezioni...') + '</div>';
        }
        this.els.results.innerHTML = h;
        this.els.results.scrollTop = 0;
    };

    /* ---------------- RICERCA / TASTIERA DI SISTEMA ---------------- */
    SP.onFocus = function (el) {
        if (!this.els || !this.els.box) { return; }
        if (el === this.els.input) { this.els.box.classList.add('focused'); }
        else { this.els.box.classList.remove('focused'); }
    };

    SP.openKeyboard = function () {
        if (!this.started || !this.els || !this.els.input) { return; }
        var inp = this.els.input;
        try { if (document.activeElement === inp) { inp.blur(); } } catch (e) { /* ignore */ }
        Focus.set(inp, false);
    };

    /* OK sul campo: se non e' attivo lo attiva (tastiera di sistema), altrimenti conferma e passa ai risultati */
    SP.onInputEnter = function () {
        if (!this.started || !this.els) { return; }
        var inp = this.els.input;
        if (document.activeElement !== inp) {
            this.openKeyboard();
            return;
        }
        this.query = U.trim(inp.value);
        inp.value = this.query;
        this.renderResults();
        var first = this.query ? this.els.results.querySelector('.card') : null;
        if (first) { Focus.set(first, false); }
        else { this.openKeyboard(); }
    };

    SP.focusResults = function () {
        if (!this.started || !this.els) { return; }
        var first = this.els.results.querySelector('.card');
        if (first) { Focus.set(first, false); }
        else { Focus.set(this.els.input, true); }
    };

    SP.handleLongPress = function (card) {
        if (!card || !this.els || !this.els.results.contains(card)) { return false; }
        var kind = card.getAttribute('data-kind');
        var idx = parseInt(card.getAttribute('data-idx'), 10);
        var item = this.results[kind] && this.results[kind][idx];
        if (!item) { return false; }
        this.toggleCardFav(card, kind, item);
        return true;
    };

    SP.toggleCardFav = function (card, kind, item) {
        var now = Store.toggleFav(kind, item);
        UI.toast(now ? 'Aggiunto ai preferiti' : 'Rimosso dai preferiti');
        var b = card.querySelector('.thumb-fav');
        if (b) { b.classList.toggle('on', now); }
    };

    SP.onClick = function (e) {
        var actEl = U.closest(e.target, '[data-act="openkbd"]');
        if (actEl && this.el.contains(actEl)) {
            if (e.target !== this.els.input) { this.openKeyboard(); }
            return;
        }
        var card = U.closest(e.target, '.card');
        if (card && this.els.results.contains(card)) {
            if (this._lp && this._lp.consumeClick(card)) { return; }
            var kind = card.getAttribute('data-kind');
            var idx = parseInt(card.getAttribute('data-idx'), 10);
            var item = this.results[kind] && this.results[kind][idx];
            if (!item) { return; }
            if (kind === 'live') {
                Player.playLive(this.results.live, idx, 'Ricerca');
            } else {
                STV.Router.go(kind === 'movies' ? 'movie' : 'seriesdetail', {
                    id: item.id, item: item,
                    list: kind === 'movies' ? this.results.movies : null,
                    index: kind === 'movies' ? idx : -1
                });
            }
        }
    };

    SP.handleKey = function (code) {
        if (code === KEY.BLUE) {
            var cur = Focus.current;
            if (cur && this.el.contains(cur) && cur.classList.contains('card')) {
                var kind = cur.getAttribute('data-kind');
                var idx = parseInt(cur.getAttribute('data-idx'), 10);
                var item = this.results[kind] && this.results[kind][idx];
                if (item) {
                    this.toggleCardFav(cur, kind, item);
                }
                return true;
            }
        }
        return false;
    };

    SP.defaultFocus = function () {
        return this.els ? this.els.input : null;
    };

    SP.onShow = function (params, mode) {
        if (!this.built) { this.build(); }
        if (!this.listening) {
            this.listening = true;
            STV.Events.on('parental:changed', this._onParental);
        }
        this.started = true;
        this.ensureData();
        if (mode === 'restore' && this.query) {
            /* riallinea risultati e preferiti */
            this.renderResults();
        } else {
            this.renderBox();
            this.renderMeta();
            if (!this.query) { this.renderResults(); }
        }
        if (params && params.openKbd) {
            var self = this;
            setTimeout(function () { if (self.started) { self.openKeyboard(); } }, 30);
        }
    };

    SP.onHide = function () {
        this.started = false;
        if (this._lp) { this._lp.cancel(); }
    };

    SP.onDestroy = function () {
        this.started = false;
        if (this._lp) { this._lp.cancel(); }
        if (this.listening) {
            this.listening = false;
            STV.Events.off('parental:changed', this._onParental);
        }
    };

    STV.Views = STV.Views || {};
    STV.Views.search = function () { return new SearchView(); };

})(window, document);
