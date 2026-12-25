/* Stream TV - catalog.js : vista catalogo (Live / Film / Serie TV) - struttura, categorie, focus */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Data = STV.Data, Store = STV.Store, UI = STV.UI, KEY = STV.KEY;
    var esc = U.escapeHtml;

    var CFG = {
        live: {
            title: 'Live', heading: 'Canali', sideSub: 'Categorie canali', thumb: 'thumb-16x9', fallback: 'tv',
            allLabel: 'Tutti i canali', unit: 'canali', emptyTitle: 'Nessun canale',
            emptyText: 'Questa categoria non contiene canali.', favTitle: 'Canali preferiti', favLabel: 'Preferiti',
            favEmpty: 'Non hai ancora aggiunto canali ai preferiti. Tieni premuto OK (o premi il tasto Blu) su un canale per aggiungerlo.'
        },
        movies: {
            title: 'Film', heading: 'Film', sideSub: 'Generi e categorie', thumb: 'thumb-2x3', fallback: 'film',
            allLabel: 'Tutti i film', unit: 'film', emptyTitle: 'Nessun film',
            emptyText: 'Questa categoria non contiene film.', favTitle: 'Film preferiti', favLabel: 'Preferiti',
            favEmpty: 'Non hai ancora aggiunto film ai preferiti. Tieni premuto OK (o premi il tasto Blu) su un film per aggiungerlo.'
        },
        series: {
            title: 'Serie TV', heading: 'Serie TV', sideSub: 'Generi e categorie', thumb: 'thumb-2x3', fallback: 'series',
            allLabel: 'Tutte le serie', unit: 'serie', emptyTitle: 'Nessuna serie',
            emptyText: 'Questa categoria non contiene serie TV.', favTitle: 'Serie TV preferite', favLabel: 'Preferiti',
            favEmpty: 'Non hai ancora aggiunto serie TV ai preferiti. Tieni premuto OK (o premi il tasto Blu) su una serie per aggiungerla.'
        }
    };

    function CatalogView(kind) {
        this.kind = kind;
        this.cfg = CFG[kind];
        this.activeNav = kind;
        this.el = document.createElement('div');
        this.el.className = 'view catalog-view kind-' + kind + ' view-hidden';
        this.cats = null;
        this.activeCat = null;
        this.catEls = {};
        this.items = [];
        this.rendered = 0;
        this.catToken = 0;
        this.started = false;
        this.focusSet = false;
        this.infoToken = 0;
        this.infoTimer = null;
        this.listening = false;
        this.parentalDirty = false;
        var self = this;
        this._onParental = function () {
            if (!self.started) { self.parentalDirty = true; return; }
            if (self.el.classList.contains('view-hidden')) { self.parentalDirty = true; return; }
            self.reloadAfterParental();
        };
    }
    var CP = CatalogView.prototype;

    /* accesso rapido agli elementi interni */
    CP.$ = function (name) {
        if (!this._els) {
            this._els = {
                catList: this.el.querySelector('.cat-list'),
                title: this.el.querySelector('.cat-title'),
                count: this.el.querySelector('.cat-count'),
                grid: this.el.querySelector('.grid'),
                state: this.el.querySelector('.grid-state'),
                wrap: this.el.querySelector('.cat-grid-wrap'),
                liveInfo: this.el.querySelector('.live-info')
            };
        }
        return this._els[name];
    };

    CP.build = function () {
        this.el.innerHTML =
            '<aside class="cat-side">' +
                '<div class="cat-side-head"><div class="cat-side-title">Categorie</div></div>' +
                '<div class="cat-list scroll-y"></div>' +
            '</aside>' +
            '<section class="cat-main">' +
                '<div class="cat-grid-wrap scroll-y"><div class="grid"></div><div class="grid-state"></div></div>' +
                (this.kind === 'live' ? '<div class="live-info hidden"></div>' : '') +
            '</section>';

        var self = this;
        this.el.addEventListener('click', function (e) {
            var catEl = U.closest(e.target, '.cat-item');
            if (catEl && self.el.contains(catEl)) { self.onCatClick(catEl); return; }
            var retry = U.closest(e.target, '[data-act="retry"]');
            if (retry && self.el.contains(retry)) { self.focusSet = false; self.loadCats(); return; }
            var card = U.closest(e.target, '.card');
            if (card && self.$('grid').contains(card)) {
                if (self._lp && self._lp.consumeClick(card)) { return; }
                self.onCardClick(card);
            }
        });
        this._lp = STV.LongPress.bind(this.el, '.card', function (card) { self.handleLongPress(card); });
        this.renderCats();
    };

    /* pressione lunga (OK tenuto premuto / mouse / touch) su una card: aggiunge o toglie dai preferiti */
    CP.handleLongPress = function (card) {
        if (!card || !this.$('grid').contains(card)) { return false; }
        var idx = parseInt(card.getAttribute('data-idx'), 10);
        var item = this.items[idx];
        if (!item) { return false; }
        this.toggleFav(item, idx);
        return true;
    };

    /* ---------------- CATEGORIE ---------------- */
    CP.catItemHtml = function (id, name, icon, count) {
        var badge = (count !== null && count !== undefined) ? '<span class="cat-badge">' + count + '</span>' : '';
        var ico = icon ? '<span class="cat-ico">' + Icons.get(icon) + '</span>' : '';
        var cls = 'cat-item focusable' + (id === '__fav' ? ' cat-item-fav' : '') + (id === '__all' ? ' cat-item-all' : '');
        return '<button type="button" class="' + cls + '" data-cat="' + esc(id) + '">' + ico +
            '<span class="cat-name">' + esc(name) + '</span>' + badge + '</button>';
    };

    CP.loadCats = function () {
        var self = this, cfg = this.cfg;
        this.setState(UI.spinner('Caricamento categorie...'));
        Data.loadCategories(this.kind, function (err, cats) {
            if (err) {
                self.showError('Impossibile caricare le categorie.', err);
                return;
            }
            self.cats = Data.filterCats(self.kind, cats || []);
            self.renderCats();
            var initial = self.cats.length ? self.cats[0].id : '__all';
            self.activeCat = null;
            self.selectCat(initial, { initial: true });
        });
    };

    CP.renderCats = function () {
        var cfg = this.cfg, h = '', i, c, favCount = Store.getFavs(this.kind).length;
        h += this.catItemHtml('__fav', cfg.favLabel, 'starFill', favCount);
        h += this.catItemHtml('__all', cfg.allLabel, '', null);
        if (this.cats && this.cats.length) { h += '<div class="cat-sep"></div>'; }
        for (i = 0; i < (this.cats || []).length; i++) {
            c = this.cats[i];
            h += this.catItemHtml(c.id, c.name, '', null);
        }
        this.$('catList').innerHTML = h;
        this.catEls = {};
        var els = this.$('catList').querySelectorAll('.cat-item');
        for (i = 0; i < els.length; i++) { this.catEls[els[i].getAttribute('data-cat')] = els[i]; }
        this.markActiveCat();
    };

    CP.refreshFavBadge = function () {
        var el = this.catEls && this.catEls['__fav'];
        if (!el) { return; }
        var badge = el.querySelector('.cat-badge');
        var n = Store.getFavs(this.kind).length;
        if (badge) { badge.innerHTML = n; }
    };

    CP.markActiveCat = function () {
        var k;
        for (k in this.catEls) {
            if (this.catEls.hasOwnProperty(k) && this.catEls[k]) {
                this.catEls[k].classList.toggle('is-active', k === this.activeCat);
            }
        }
    };

    CP.catName = function (id) {
        var i, list = this.cats || [];
        for (i = 0; i < list.length; i++) { if (String(list[i].id) === String(id)) { return list[i].name; } }
        return '';
    };

    CP.currentCatName = function () {
        if (this.activeCat === '__fav') { return 'Preferiti'; }
        if (this.activeCat === '__all' || this.activeCat === null) { return this.cfg.allLabel; }
        return this.catName(this.activeCat) || this.cfg.heading;
    };

    CP.onCatClick = function (catEl) {
        var id = catEl.getAttribute('data-cat');
        if (id === null || id === this.activeCat) { return; }
        this.selectCat(id, {});
    };

    CP.selectCat = function (catId, opts) {
        opts = opts || {};
        if (!opts.force && catId === this.activeCat && !opts.initial) { return; }
        this.activeCat = catId;
        this.markActiveCat();
        var title = catId === '__fav' ? this.cfg.favTitle : catId === '__all' ? this.cfg.allLabel : (this.catName(catId) || this.cfg.heading);
        if (this.$('title')) { this.$('title').innerHTML = esc(title); }
        if (this.$('count')) { this.$('count').innerHTML = ''; }
        var token = ++this.catToken;
        this.items = [];
        this.rendered = 0;
        this.$('grid').innerHTML = '';
        this.setState(UI.spinner('Caricamento...'));
        this.$('wrap').scrollTop = 0;
        if (this.kind === 'live' && this.$('liveInfo')) {
            this.$('liveInfo').classList.add('hidden');
            this.$('liveInfo').innerHTML = '';
        }
        if (catId === '__fav') {
            this.applyItems(Store.getFavs(this.kind), token, true);
            return;
        }
        var self = this;
        Data.loadStreams(this.kind, catId === '__all' ? null : catId, function (err, list) {
            if (token !== self.catToken) { return; }
            if (err) { self.showError('Impossibile caricare i contenuti.', err); return; }
            self.applyItems(list || [], token, false);
        });
    };

    CP.applyItems = function (list, token, isFav) {
        if (token !== this.catToken) { return; }
        list = Data.filterItems(this.kind, list || []);
        this.items = list;
        this.rendered = 0;
        this.$('grid').innerHTML = '';
        this.$('wrap').scrollTop = 0;
        if (this.$('count')) { this.$('count').innerHTML = list.length + ' ' + this.cfg.unit; }
        if (!list.length) {
            if (isFav) { this.setState(UI.empty('star', 'Nessun preferito', this.cfg.favEmpty)); }
            else { this.setState(UI.empty(this.cfg.fallback, this.cfg.emptyTitle, this.cfg.emptyText)); }
        } else {
            this.setState('');
            this.appendChunk();
        }
        if (this.activeCat === '__fav') { this.refreshFavBadge(); }
        if (!this.focusSet) {
            this.focusSet = true;
            this.focusSidebar();
        }
    };

    CP.focusSidebar = function () {
        if (this.el.classList.contains('view-hidden')) { return; }
        var target = this.catEls[this.activeCat] || this.catEls['__all'];
        if (!target) { return; }
        if (Focus.current && this.el.contains(Focus.current) && Focus.current !== this.catEls['__all']) { return; }
        Focus.set(target, true);
    };

    CP.setState = function (html) {
        var state = this.$('state'), grid = this.$('grid');
        state.innerHTML = html || '';
        if (html) { grid.style.display = 'none'; } else { grid.style.display = ''; }
    };

    CP.showError = function (msg, err) {
        var html = UI.empty('info', msg, (err && err.message) ? err.message : '') +
            '<div class="state-actions"><button type="button" class="btn btn-primary focusable" data-act="retry">' +
            Icons.get('refresh') + '<span>Riprova</span></button></div>';
        this.setState(html);
        if (this.el.classList.contains('view-hidden')) { return; }
        var b = this.$('state').querySelector('[data-act="retry"]');
        if (b && (!Focus.current || !this.el.contains(Focus.current))) { Focus.set(b, true); }
    };

    /* ---------------- FOCUS / TASTI / CICLO DI VITA ---------------- */
    CP.onFocus = function (el) {
        if (!el || !el.classList) { return; }
        if (el.classList.contains('card')) { this.onCardFocus(el); }
    };

    CP.handleKey = function (code, e) {
        if (code === KEY.BLUE) {
            var cur = Focus.current;
            if (cur && this.el.contains(cur) && cur.classList.contains('card')) {
                var idx = parseInt(cur.getAttribute('data-idx'), 10);
                var item = this.items[idx];
                if (item) { this.toggleFav(item, idx); }
                return true;
            }
        }
        return false;
    };

    CP.defaultFocus = function () {
        if (!this.catEls) { return null; }
        return this.catEls[this.activeCat] || this.catEls['__all'] || null;
    };

    CP.reloadAfterParental = function () {
        this.parentalDirty = false;
        this.focusSet = false;
        this.cats = null;
        this.activeCat = null;
        this.loadCats();
    };

    CP.onShow = function (params, mode) {
        var self = this;
        Focus.afterFocus = function (el) { self.onFocus(el); };
        if (!this.listening) {
            this.listening = true;
            STV.Events.on('parental:changed', this._onParental);
            STV.Events.on('favs:changed', function (kind) {
                if (kind === self.kind && self.started) { self.refreshFavBadge(); }
            });
        }
        if (!this.started) {
            this.started = true;
            this.focusSet = false;
            this.build();
            this.loadCats();
            return;
        }
        if (this.parentalDirty) {
            this.reloadAfterParental();
            return;
        }
        this.refreshFavBadge();
        if (this.activeCat === '__fav' && mode === 'restore') {
            this.selectCat('__fav', { force: true });
        }
        if (mode === 'restore') { this.focusSet = true; }
        if (this.kind === 'live' && this.$('liveInfo') && Focus.current && this.el.contains(Focus.current) && Focus.current.classList.contains('card')) {
            this.onCardFocus(Focus.current);
        }
    };

    CP.onHide = function () {
        if (this.infoTimer) { clearTimeout(this.infoTimer); this.infoTimer = null; }
        this.infoToken++;
    };

    CP.onDestroy = function () {
        if (this.infoTimer) { clearTimeout(this.infoTimer); this.infoTimer = null; }
        if (this._lp) { this._lp.cancel(); }
        if (this.listening) {
            this.listening = false;
            STV.Events.off('parental:changed', this._onParental);
        }
    };

    STV.CatalogView = CatalogView;
    STV.Views = STV.Views || {};
    STV.Views.catalog = function (kind) { return new CatalogView(kind); };

})(window, document);
