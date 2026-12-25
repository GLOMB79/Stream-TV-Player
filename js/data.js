/* Stream TV - data.js : cache di sessione (categorie, cataloghi, dettagli, EPG) */
(function (window) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util;
    var EPG_TTL = 5 * 60 * 1000;

    function later(fn) { setTimeout(fn, 0); }

    function isDecoName(name) {
        return !!(STV.Api && STV.Api.isIndexCategoryName && STV.Api.isIndexCategoryName(U.cleanText(name || '')));
    }

    function filterByCat(list, catId) {
        if (catId === null || catId === undefined || catId === '') { return list.slice(0); }
        var out = [], i;
        for (i = 0; i < list.length; i++) { if (String(list[i].categoryId) === String(catId)) { out.push(list[i]); } }
        return out;
    }

    var Data = {
        client: null,
        profile: null,
        userInfo: null,
        serverInfo: null,
        cats: { live: null, movies: null, series: null },
        all: { live: null, movies: null, series: null },
        catCache: { live: {}, movies: {}, series: {} },
        _catsQueue: { live: [], movies: [], series: [] },
        _catsBusy: { live: false, movies: false, series: false },
        _allQueue: { live: [], movies: [], series: [] },
        _allBusy: { live: false, movies: false, series: false },
        detailCache: {},
        _detailBusy: {},
        epgCache: {},

        reset: function (client, auth) {
            this.client = client;
            this.profile = client ? client.profile : null;
            this.userInfo = auth ? auth.userInfo : null;
            this.serverInfo = auth ? auth.serverInfo : null;
            this.cats = { live: null, movies: null, series: null };
            this.all = { live: null, movies: null, series: null };
            this.catCache = { live: {}, movies: {}, series: {} };
            this._catsQueue = { live: [], movies: [], series: [] };
            this._catsBusy = { live: false, movies: false, series: false };
            this._allQueue = { live: [], movies: [], series: [] };
            this._allBusy = { live: false, movies: false, series: false };
            this.detailCache = {};
            this._detailBusy = {};
            this.epgCache = {};
        },

        /* ---------------- CATEGORIE ---------------- */
        loadCategories: function (kind, cb) {
            var self = this;
            if (this.cats[kind]) {
                var cached = this.cats[kind];
                later(function () { cb(null, cached); });
                return;
            }
            this._catsQueue[kind].push(cb);
            if (this._catsBusy[kind]) { return; }
            this._catsBusy[kind] = true;
            this.client.getCategories(kind, function (err, list) {
                self._catsBusy[kind] = false;
                if (!err) {
                    self.cats[kind] = list || [];
                    STV.Events.emit('data:cats', kind);
                }
                var q = self._catsQueue[kind];
                self._catsQueue[kind] = [];
                for (var i = 0; i < q.length; i++) { q[i](err, self.cats[kind]); }
            });
        },

        getCachedCategories: function (kind) { return this.cats[kind]; },

        /* ---------------- STREAM (per categoria o tutti) ---------------- */
        loadStreams: function (kind, catId, cb) {
            var self = this;
            var hasCat = !(catId === null || catId === undefined || catId === '');
            if (this.all[kind]) {
                var filtered = filterByCat(this.all[kind], catId);
                later(function () { cb(null, filtered); });
                return;
            }
            if (hasCat && this.catCache[kind][catId]) {
                var cc = this.catCache[kind][catId];
                later(function () { cb(null, cc); });
                return;
            }
            function fetchStreams() {
                self.client.getStreams(kind, hasCat ? catId : null, function (err, list) {
                    if (err) { cb(err); return; }
                    list = list || [];
                    if (hasCat) { self.catCache[kind][catId] = list; }
                    else { self.all[kind] = list; STV.Events.emit('data:all', kind); }
                    cb(null, list);
                });
            }
            /* per l'elenco completo ("Tutti i canali/film/serie") servono prima le categorie:
               il client scarta i flussi delle categorie-indice decorative */
            if (!hasCat && !this.cats[kind]) {
                this.loadCategories(kind, function () { fetchStreams(); });
                return;
            }
            fetchStreams();
        },

        /* carica l'intero catalogo (per ricerca, condivisione cache) */
        loadAll: function (kind, cb) {
            var self = this;
            function filteredAll() {
                var arr = Data.filterItems(kind, self.all[kind]);
                later(function () { cb(null, arr); });
            }
            if (this.all[kind]) {
                if (STV.Store.getParental().enabled && !this.cats[kind]) {
                    this.loadCategories(kind, function () { filteredAll(); });
                    return;
                }
                filteredAll();
                return;
            }
            this._allQueue[kind].push(cb);
            if (this._allBusy[kind]) { return; }
            this._allBusy[kind] = true;
            /* carica sempre prima le categorie: servono a riconoscere le categorie-indice
               (--- Italia ---, === example ===) e a nascondere anche i flussi che contengono */
            this.loadCategories(kind, function () {
                self.client.getStreams(kind, null, function (err, list) {
                    self._allBusy[kind] = false;
                    if (!err) {
                        self.all[kind] = list || [];
                        STV.Events.emit('data:all', kind);
                    }
                    var q = self._allQueue[kind];
                    self._allQueue[kind] = [];
                    for (var i = 0; i < q.length; i++) { q[i](err, self.all[kind]); }
                });
            });
        },

        preload: function () {
            /* riscalda le categorie in sottofondo, senza bloccare la UI */
            var self = this, kinds = ['live', 'movies', 'series'], i = 0;
            function next() {
                if (i >= kinds.length) { return; }
                var kind = kinds[i++];
                if (self.cats[kind]) { next(); return; }
                self.loadCategories(kind, function () { next(); });
            }
            next();
        },

        /* ---------------- DETTAGLI ---------------- */
        getMovieInfo: function (id, cb) {
            var self = this;
            var key = 'movie:' + id;
            if (this.detailCache[key]) {
                var c = this.detailCache[key];
                later(function () { cb(null, c); });
                return;
            }
            if (this._detailBusy[key]) {
                this._detailBusy[key].push(cb);
                return;
            }
            this._detailBusy[key] = [cb];
            this.client.getMovieInfo(id, function (err, info) {
                var q = self._detailBusy[key] || [];
                delete self._detailBusy[key];
                if (!err) { self.detailCache[key] = info; }
                for (var i = 0; i < q.length; i++) { q[i](err, info); }
            });
        },

        getSeriesInfo: function (id, cb) {
            var self = this;
            var key = 'series:' + id;
            if (this.detailCache[key]) {
                var c = this.detailCache[key];
                later(function () { cb(null, c); });
                return;
            }
            if (this._detailBusy[key]) {
                this._detailBusy[key].push(cb);
                return;
            }
            this._detailBusy[key] = [cb];
            this.client.getSeriesInfo(id, function (err, info) {
                var q = self._detailBusy[key] || [];
                delete self._detailBusy[key];
                if (!err) { self.detailCache[key] = info; }
                for (var i = 0; i < q.length; i++) { q[i](err, info); }
            });
        },

        /* ---------------- EPG ---------------- */
        _epgEntry: function (streamId) {
            var k = String(streamId);
            if (!this.epgCache[k]) {
                this.epgCache[k] = { shortTs: 0, short: null, shortQ: null, fullTs: 0, full: null, fullQ: null };
            }
            return this.epgCache[k];
        },

        getEpgShort: function (streamId, limit, cb) {
            var self = this, k = String(streamId), e = this._epgEntry(streamId), now = Date.now();
            if (e.short && (now - e.shortTs) < EPG_TTL) {
                var list = e.short;
                later(function () { cb(null, list); });
                return;
            }
            if (e.shortQ) { e.shortQ.push(cb); return; }
            e.shortQ = [cb];
            this.client.getShortEpg(k, limit || 4, function (err, list) {
                var q = e.shortQ || [];
                e.shortQ = null;
                if (!err) { e.short = list || []; e.shortTs = Date.now(); }
                for (var i = 0; i < q.length; i++) { q[i](err, e.short || []); }
            });
        },

        getEpgFull: function (streamId, cb) {
            var self = this, k = String(streamId), e = this._epgEntry(streamId), now = Date.now();
            if (e.full && (now - e.fullTs) < EPG_TTL) {
                var list = e.full;
                later(function () { cb(null, list); });
                return;
            }
            if (e.fullQ) { e.fullQ.push(cb); return; }
            e.fullQ = [cb];
            this.client.getFullEpg(k, function (err, list) {
                var q = e.fullQ || [];
                e.fullQ = null;
                if (!err) { e.full = list || []; e.fullTs = Date.now(); }
                for (var i = 0; i < q.length; i++) { q[i](err, e.full || []); }
            });
        },

        /* ---------------- PARENTAL CONTROL (filtro contenuti per adulti) ---------------- */
        isAdultText: function (s) {
            var re = /(?:^|[^a-z0-9])(adult[io]?|adulti|xxx|porn[oa]?|erotic[io]?|sexy|hot|hardcore|bdsm|fetish|mature|milf|onlyfans|18\+|18plus|bollent[ie]|notte\s+premium)(?:[^a-z0-9]|$)/i;
            return re.test(String(s === null || s === undefined ? '' : s));
        },
        isCatBlocked: function (kind, catId) {
            if (!STV.Store.getParental().enabled) { return false; }
            var list = this.cats[kind] || [], i;
            for (i = 0; i < list.length; i++) {
                if (String(list[i].id) === String(catId) && this.isAdultText(list[i].name)) { return true; }
            }
            return false;
        },
        isItemBlocked: function (kind, item) {
            if (!STV.Store.getParental().enabled || !item) { return false; }
            if (this.isAdultText(item.name)) { return true; }
            var list = this.cats[kind] || [], i, cid = String(item.categoryId === undefined || item.categoryId === null ? '' : item.categoryId);
            if (!cid) { return false; }
            for (i = 0; i < list.length; i++) {
                if (String(list[i].id) === cid && this.isAdultText(list[i].name)) { return true; }
            }
            return false;
        },
        filterCats: function (kind, list) {
            var adult = STV.Store.getParental().enabled;
            var out = [], i, c;
            list = list || [];
            for (i = 0; i < list.length; i++) {
                c = list[i];
                if (!c || isDecoName(c.name)) { continue; }
                if (adult && this.isAdultText(c.name)) { continue; }
                out.push(c);
            }
            return out;
        },
        filterItems: function (kind, list) {
            var adult = STV.Store.getParental().enabled;
            var out = [], i, it;
            list = list || [];
            for (i = 0; i < list.length; i++) {
                it = list[i];
                if (!it || isDecoName(it.name)) { continue; }
                if (adult && this.isItemBlocked(kind, it)) { continue; }
                out.push(it);
            }
            return out;
        },

        /* programma corrente e successivo da una lista EPG ordinata */
        nowNext: function (list) {
            var now = Date.now(), cur = null, next = null, i, p;
            if (!list || !list.length) { return { now: null, next: null }; }
            for (i = 0; i < list.length; i++) {
                p = list[i];
                if (!p.startTs && !p.endTs) { continue; }
                if (p.startTs <= now && (!p.endTs || now < p.endTs)) { cur = p; }
                else if (p.startTs > now) { if (!next || p.startTs < next.startTs) { next = p; } }
            }
            return { now: cur, next: next };
        }
    };

    STV.Data = Data;
})(window);
