/* Stream TV - views/details-series.js : pagina dettagli Serie TV (metadati, stagioni, episodi, ripresa) */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Data = STV.Data, Store = STV.Store, UI = STV.UI, Player = STV.Player, KEY = STV.KEY;
    var esc = U.escapeHtml;

    function extractYear(s) {
        var m = String(s || '').match(/\b(19\d{2}|20\d{2})\b/);
        return m ? m[1] : '';
    }

    function pickBackdrop(bp) {
        if (!bp) { return ''; }
        if (typeof bp === 'string') {
            var t = U.trim(bp);
            if (t.charAt(0) === '[') {
                try { var a = JSON.parse(t); return a && a.length ? String(a[0]) : ''; } catch (e) { return ''; }
            }
            if (t.charAt(0) === '{') { return ''; }
            return t;
        }
        if (Object.prototype.toString.call(bp) === '[object Array]') { return bp.length ? String(bp[0]) : ''; }
        return '';
    }

    function parseRating(r, r5) {
        var n = parseFloat(String(r === null || r === undefined ? '' : r).replace(',', '.'));
        if (!isNaN(n) && n > 0) { return (Math.round(Math.min(10, n) * 10) / 10).toFixed(1); }
        var n5 = parseFloat(String(r5 === null || r5 === undefined ? '' : r5).replace(',', '.'));
        if (!isNaN(n5) && n5 > 0) { return (Math.round(Math.min(10, n5 * 2) * 10) / 10).toFixed(1); }
        return '';
    }

    function SeriesDetail(params) {
        params = params || {};
        this.el = document.createElement('div');
        this.el.className = 'view detail-view series-detail view-hidden';
        this.activeNav = 'series';
        this.topbarTitle = 'Dettaglio Serie';
        this.managesFocus = true;
        this.id = String(params.id !== undefined ? params.id : (params.item ? params.item.id : ''));
        this.item = params.item || { id: this.id, name: 'Serie TV', icon: '' };
        this.params = params;
        this.seasons = null;
        this.rawInfo = null;
        this.loaded = false;
        this.error = null;
        this.token = 0;
        this.activeSeason = null;
        this.epById = {};
        this.destroyed = false;
        this._dirty = false;
        var self = this;
        this._onClick = function (e) { self.onClick(e); };
        this._onResume = function () {
            if (Player.active) { self._dirty = true; return; }
            if (self.loaded && !self.destroyed) { self.refreshProgress(); }
        };
        this._onClosed = function () {
            if (self._dirty) {
                self._dirty = false;
                if (self.loaded && !self.destroyed) { self.refreshProgress(); }
            }
        };
    }
    var SP = SeriesDetail.prototype;

    SP.meta = function () {
        var it = this.item || {}, raw = this.rawInfo || {};
        var name = U.cleanText(it.name || raw.name || 'Serie TV');
        var genre = U.cleanText(it.genre || raw.genre || '');
        var year = it.year || extractYear(raw.releaseDate || raw.release_date || raw.first_air_date || raw.name || '');
        var plot = U.cleanText(it.plot || raw.description || raw.plot || '');
        var cast = U.cleanText(it.cast || raw.cast || '');
        var director = U.cleanText(it.director || raw.director || '');
        var rating = it.rating || parseRating(raw.rating, raw.rating_5based);
        var backdrop = it.backdrop || pickBackdrop(raw.backdrop_path) || '';
        var poster = it.icon || raw.cover || raw.cover_big || '';
        var releaseDate = U.cleanText(raw.releaseDate || raw.release_date || '');
        return {
            name: name, genre: genre, year: year, plot: plot, cast: cast, director: director,
            rating: rating, backdrop: backdrop, poster: poster, releaseDate: releaseDate
        };
    };

    SP.favItem = function () {
        var it = this.item || {}, m = this.meta();
        return {
            id: it.id !== undefined ? it.id : this.id, name: m.name, icon: m.poster,
            categoryId: it.categoryId || '', year: m.year, ext: 'mp4'
        };
    };

    /* ---------------- STATI ---------------- */
    SP.renderSkeleton = function () {
        this.el.innerHTML = '<div class="detail-bg"></div><div class="detail-shade"></div>' +
            '<div class="detail-loading">' + UI.spinner('Caricamento dettagli...') + '</div>';
        this.els = null;
    };

    SP.renderError = function () {
        var msg = (this.error && this.error.message) ? this.error.message : 'Impossibile caricare i dettagli della serie.';
        this.el.innerHTML = '<div class="detail-bg"></div><div class="detail-shade"></div>' +
            '<div class="detail-error">' + UI.empty('info', 'Dettagli non disponibili', msg) +
            '<div class="state-actions">' +
                '<button type="button" class="btn btn-primary focusable" data-act="retry">' + Icons.get('refresh') + '<span>Riprova</span></button>' +
                '<button type="button" class="btn focusable" data-act="back">' + Icons.get('back') + '<span>Indietro</span></button>' +
            '</div></div>';
        this.els = null;
        var b = this.el.querySelector('[data-act="retry"]');
        if (b) { Focus.set(b, true); }
    };

    /* ---------------- RENDER PRINCIPALE ---------------- */
    SP.render = function () {
        var m = this.meta(), self = this, i, s;
        /* conserva il focus se l'utente stava gia' navigando nella vista (es. dati caricati in ritardo) */
        var prev = Focus.current, prevIn = !!(prev && this.el.contains(prev)), keep = null, extFocus = false;
        if (prevIn) {
            if (prev.getAttribute('data-ep-id')) { keep = { ep: prev.getAttribute('data-ep-id'), act: prev.getAttribute('data-act') }; }
            else if (prev.getAttribute('data-season') !== null) { keep = { season: prev.getAttribute('data-season') }; }
            else if (prev.getAttribute('data-act')) { keep = { act: prev.getAttribute('data-act') }; }
        } else if (prev && document.body.contains(prev)) { extFocus = true; }
        var totalEps = 0;
        for (i = 0; i < (this.seasons || []).length; i++) { totalEps += (this.seasons[i].episodes || []).length; }

        var chips = [];
        if (m.rating) { chips.push('<span class="chip chip-rating">' + Icons.get('starFill') + '<span>' + esc(m.rating) + '</span></span>'); }
        if (m.year) { chips.push('<span class="chip">' + esc(String(m.year)) + '</span>'); }
        if (this.seasons && this.seasons.length) {
            var sc = this.seasons.length === 1 ? '1 stagione' : this.seasons.length + ' stagioni';
            chips.push('<span class="chip">' + Icons.get('list') + '<span>' + sc + ' · ' + totalEps + ' episodi</span></span>');
        }

        var genres = String(m.genre || '').split(/[,/]/), gh = '', g;
        for (i = 0; i < genres.length; i++) {
            g = U.trim(genres[i]);
            if (g) { gh += '<span class="genre">' + esc(g) + '</span>'; }
        }

        var credits = '';
        if (m.director) { credits += '<div class="credit"><span class="credit-lbl">Regia</span><span class="credit-val">' + esc(m.director) + '</span></div>'; }
        if (m.cast) { credits += '<div class="credit"><span class="credit-lbl">Cast</span><span class="credit-val">' + esc(m.cast) + '</span></div>'; }

        var fav = Store.isFav('series', this.id);
        var thumb = UI.thumb({ icon: m.poster, name: m.name, cls: 'thumb-2x3', fallbackIcon: 'series' });

        var seasonsHtml = '';
        for (i = 0; i < (this.seasons || []).length; i++) {
            s = this.seasons[i];
            var label = 'Stagione ' + s.season;
            if (s.season === 0) { label = 'Speciali'; }
            var nep = (s.episodes || []).length;
            seasonsHtml += '<button type="button" class="season-item focusable" role="button" data-act="season" data-season="' + esc(String(s.season)) + '">' +
                '<span class="season-name">' + esc(label) + '</span>' +
                '<span class="season-count">' + nep + (nep === 1 ? ' episodio' : ' episodi') + '</span></button>';
        }

        this.el.innerHTML =
            '<div class="detail-bg"' + (m.backdrop ? ' style="background-image:url(&quot;' + esc(m.backdrop) + '&quot;)"' : '') + '></div>' +
            '<div class="detail-shade"></div>' +
            '<div class="detail-scroll scroll-y">' +
                '<div class="detail-hero">' +
                    '<div class="detail-poster">' + thumb + '</div>' +
                    '<div class="detail-info">' +
                        '<h1 class="detail-title">' + esc(m.name) + '</h1>' +
                        (chips.length ? '<div class="detail-chips">' + chips.join('') + '</div>' : '') +
                        (gh ? '<div class="detail-genres">' + gh + '</div>' : '') +
                        '<p class="detail-plot">' + esc(m.plot || 'Nessuna descrizione disponibile.') + '</p>' +
                        (credits ? '<div class="detail-credits">' + credits + '</div>' : '') +
                        '<div class="detail-actions">' +
                            '<button type="button" class="btn btn-lg detail-fav focusable' + (fav ? ' is-on' : '') + '" data-act="fav">' +
                                Icons.get(fav ? 'starFill' : 'star') + '<span>' + (fav ? 'Nei preferiti' : 'Aggiungi ai preferiti') + '</span></button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
                '<div class="episodes-section">' +
                    '<div class="seasons-col">' +
                        '<div class="eps-lbl">Stagioni</div>' +
                        '<div class="season-list" id="sd-seasons">' + seasonsHtml + '</div>' +
                    '</div>' +
                    '<div class="eps-col">' +
                        '<div class="eps-lbl" id="sd-season-lbl"></div>' +
                        '<div class="ep-list" id="sd-eps"></div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        this.els = {
            scroll: this.el.querySelector('.detail-scroll'),
            eps: this.el.querySelector('#sd-eps'),
            seasons: this.el.querySelector('#sd-seasons'),
            seasonLbl: this.el.querySelector('#sd-season-lbl')
        };
        this.loaded = true;
        if (extFocus) { return; }
        if (keep && this.restoreKeepFocus(keep)) { return; }
        this.focusInitial();
    };

    SP.restoreKeepFocus = function (keep) {
        var i, j, eps, el, rows, items, btn;
        if (keep.ep !== undefined && keep.ep !== null) {
            for (i = 0; i < (this.seasons || []).length; i++) {
                eps = this.seasons[i].episodes || [];
                for (j = 0; j < eps.length; j++) {
                    if (String(eps[j].id) === String(keep.ep)) {
                        this.renderEpisodes(this.seasons[i].season);
                        rows = this.els.eps.querySelectorAll('.ep-row');
                        for (j = 0; j < rows.length; j++) {
                            if (rows[j].getAttribute('data-ep-id') === String(keep.ep)) {
                                btn = this.epButtonFor(rows[j], keep.act);
                                if (btn) { Focus.set(btn, true); return true; }
                            }
                        }
                        return false;
                    }
                }
            }
            return false;
        }
        if (keep.season !== undefined && keep.season !== null) {
            this.renderEpisodes(Number(keep.season));
            items = this.els.seasons ? this.els.seasons.querySelectorAll('.season-item') : [];
            for (i = 0; i < items.length; i++) {
                if (items[i].getAttribute('data-season') === String(keep.season)) { Focus.set(items[i], true); return true; }
            }
            return false;
        }
        if (keep.act) {
            el = this.el.querySelector('[data-act="' + keep.act + '"]');
            if (el) { Focus.set(el, true); return true; }
        }
        return false;
    };

    /* ---------------- STAGIONI / EPISODI ---------------- */
    SP.seasonEpisodes = function (season) {
        var i, list = this.seasons || [];
        for (i = 0; i < list.length; i++) {
            if (Number(list[i].season) === Number(season)) { return list[i].episodes || []; }
        }
        return [];
    };

    SP.epStatusHtml = function (ep) {
        var r = Store.getResume('episode:' + ep.id), watched = Store.isWatched('episode:' + ep.id), h = '';
        if (r && r.pos >= 15) {
            var pct = r.dur > 0 ? U.clamp(r.pos / r.dur, 0, 1) * 100 : 0;
            h += '<div class="ep-prog"><div class="ep-bar"><div style="width:' + pct.toFixed(1) + '%"></div></div>' +
                '<span class="ep-prog-txt">' + Icons.get('play') + 'Riprendi da ' + U.formatTime(r.pos) + ' · ' + Math.round(pct) + '%</span></div>';
        }
        if (watched) {
            h += '<span class="ep-watched">' + Icons.get('check') + '<span>Visto</span></span>';
        }
        return h;
    };

    SP.epSideHtml = function (ep, hasRes) {
        var id = esc(String(ep.id));
        var h = '<button type="button" class="ep-btn ep-btn-play focusable" data-act="ep-play" data-ep-id="' + id + '">' +
            Icons.get('play') + '<span>Riproduci</span></button>';
        if (hasRes) {
            h += '<button type="button" class="ep-btn ep-btn-resume focusable" data-act="ep-resume" data-ep-id="' + id + '">' +
                Icons.get('replay') + '<span>Riprendi</span></button>';
        }
        return h;
    };

    SP.epButtonFor = function (row, act) {
        if (!row) { return null; }
        var b = null;
        if (act === 'ep-resume') { b = row.querySelector('[data-act="ep-resume"]'); }
        if (!b) { b = row.querySelector('[data-act="ep-play"]'); }
        return b || row.querySelector('.focusable');
    };

    SP.epRowHtml = function (ep) {
        var r = Store.getResume('episode:' + ep.id);
        var watched = Store.isWatched('episode:' + ep.id);
        var hasRes = !!(r && r.pos >= 15);
        var epTitle = ep.title || ('Episodio ' + ep.episodeNum);
        var thumb = UI.thumb({
            icon: ep.image || '', name: (this.item.name || '') + ' ' + epTitle, cls: 'thumb-16x9',
            fallbackIcon: 'series', badgeHtml: '<span class="ep-num">E' + esc(String(ep.episodeNum)) + '</span>'
        });
        var meta = '';
        if (ep.durationText) { meta += '<span class="ep-meta-item">' + Icons.get('clock') + '<span>' + esc(ep.durationText) + '</span></span>'; }
        if (ep.airDate) { meta += '<span class="ep-meta-item">' + Icons.get('calendar') + '<span>' + esc(ep.airDate) + '</span></span>'; }
        if (ep.rating) { meta += '<span class="ep-meta-item ep-meta-rating">' + Icons.get('starFill') + '<span>' + esc(ep.rating) + '</span></span>'; }
        var status = this.epStatusHtml(ep);
        return '<div class="ep-row' + (watched ? ' is-watched' : '') + (hasRes ? ' has-resume' : '') + '" data-ep-id="' + esc(String(ep.id)) + '">' +
            '<div class="ep-thumb">' + thumb + '</div>' +
            '<div class="ep-main">' +
                '<span class="ep-code">Ep. ' + esc(String(ep.episodeNum)) + '</span>' +
                '<div class="ep-title">' + esc(epTitle) + '</div>' +
                (meta ? '<div class="ep-meta">' + meta + '</div>' : '') +
                (ep.plot ? '<div class="ep-plot">' + esc(ep.plot) + '</div>' : '') +
                '<div class="ep-status">' + status + '</div>' +
            '</div>' +
            '<div class="ep-side">' + this.epSideHtml(ep, hasRes) + '</div>' +
            '</div>';
    };

    SP.renderEpisodes = function (season) {
        this.activeSeason = season;
        if (this.els.seasons) {
            var items = this.els.seasons.querySelectorAll('.season-item'), i;
            for (i = 0; i < items.length; i++) {
                items[i].classList.toggle('is-active', Number(items[i].getAttribute('data-season')) === Number(season));
            }
        }
        if (this.els.seasonLbl) {
            this.els.seasonLbl.innerHTML = esc(Number(season) === 0 ? 'Speciali' : 'Stagione ' + season);
        }
        var list = this.seasonEpisodes(season), h = '', i;
        this.epById = {};
        if (!list.length) {
            this.els.eps.innerHTML = UI.empty('series', 'Nessun episodio', 'Questa stagione non contiene episodi disponibili.');
            return;
        }
        for (i = 0; i < list.length; i++) {
            this.epById[list[i].id] = list[i];
            h += this.epRowHtml(list[i]);
        }
        this.els.eps.innerHTML = h;
    };

    SP.selectSeason = function (season, moveFocus) {
        this.renderEpisodes(season);
        if (moveFocus) {
            var row = this.els.eps.querySelector('.ep-row.has-resume') || this.els.eps.querySelector('.ep-row');
            var target = this.epButtonFor(row, null);
            if (target) { Focus.set(target, true); }
        }
    };

    SP.pickSeason = function () {
        var best = null, bestTs = 0, i, j, eps, r, sList = this.seasons || [];
        for (i = 0; i < sList.length; i++) {
            eps = sList[i].episodes || [];
            for (j = 0; j < eps.length; j++) {
                r = Store.getResume('episode:' + eps[j].id);
                if (r && (r.updated || 0) > bestTs) { bestTs = r.updated || 0; best = sList[i].season; }
            }
        }
        if (best !== null) { return best; }
        return sList.length ? sList[0].season : null;
    };

    SP.focusInitial = function () {
        var season = this.pickSeason();
        if (season === null) {
            var fb = this.el.querySelector('[data-act="fav"]');
            if (fb) { Focus.set(fb, true); }
            return;
        }
        this.renderEpisodes(season);
        if (this.els.scroll) { this.els.scroll.scrollTop = 0; }
        var row = this.els.eps.querySelector('.ep-row.has-resume') || this.els.eps.querySelector('.ep-row');
        var target = this.epButtonFor(row, null);
        if (target) { Focus.set(target, true); return; }
        var activeItem = this.els.seasons ? this.els.seasons.querySelector('.season-item.is-active') : null;
        if (activeItem) { Focus.set(activeItem, true); return; }
        var fb2 = this.el.querySelector('[data-act="fav"]');
        if (fb2) { Focus.set(fb2, true); }
    };

    SP.onFocus = function (el) {
        if (!this.els || !this.els.eps) { return; }
        var rows = this.els.eps.querySelectorAll('.ep-row'), i, row;
        for (i = 0; i < rows.length; i++) {
            row = rows[i];
            if (el && row.contains(el)) { row.classList.add('is-focus'); }
            else { row.classList.remove('is-focus'); }
        }
    };

    SP.refreshProgress = function () {
        if (!this.els || !this.els.eps) { return; }
        var cur = Focus.current;
        var curIn = !!(cur && this.els.eps.contains(cur));
        var curEp = curIn ? cur.getAttribute('data-ep-id') : null;
        var curAct = curIn ? cur.getAttribute('data-act') : null;
        var rows = this.els.eps.querySelectorAll('.ep-row'), i, row, id, ep, status, side, watched, r, hasRes, targetRow, btn;
        for (i = 0; i < rows.length; i++) {
            row = rows[i];
            id = row.getAttribute('data-ep-id');
            ep = this.epById[id];
            if (!ep) { continue; }
            r = Store.getResume('episode:' + ep.id);
            watched = Store.isWatched('episode:' + ep.id);
            hasRes = !!(r && r.pos >= 15);
            status = row.querySelector('.ep-status');
            if (status) { status.innerHTML = this.epStatusHtml(ep); }
            side = row.querySelector('.ep-side');
            if (side) { side.innerHTML = this.epSideHtml(ep, hasRes); }
            row.classList.toggle('is-watched', watched);
            row.classList.toggle('has-resume', hasRes);
        }
        if (curIn && curEp) {
            targetRow = null;
            for (i = 0; i < rows.length; i++) {
                if (rows[i].getAttribute('data-ep-id') === String(curEp)) { targetRow = rows[i]; break; }
            }
            btn = this.epButtonFor(targetRow, curAct);
            if (btn && btn !== Focus.current) { Focus.set(btn, true); }
        }
    };

    /* ---------------- AZIONI ---------------- */
    SP.playEp = function (epId, restart) {
        var ep = this.epById[epId];
        if (!ep) { return; }
        var r = Store.getResume('episode:' + ep.id);
        var startMs = (!restart && r && r.pos >= 15) ? r.pos * 1000 : 0;
        if (restart) { Store.removeResume('episode:' + ep.id); }
        var m = this.meta();
        var series = {
            id: this.id, name: this.item.name || m.name || 'Serie TV',
            cover: m.poster || '', seasons: this.seasons || []
        };
        Player.playEpisode(series, ep, startMs);
    };

    SP.toggleFavorite = function (btn) {
        var now = Store.toggleFav('series', this.favItem());
        UI.toast(now ? 'Aggiunta ai preferiti' : 'Rimossa dai preferiti');
        if (btn) {
            btn.classList.toggle('is-on', now);
            btn.innerHTML = Icons.get(now ? 'starFill' : 'star') + '<span>' + (now ? 'Nei preferiti' : 'Aggiungi ai preferiti') + '</span>';
        }
    };

    SP.onClick = function (e) {
        var t = U.closest(e.target, '[data-act]');
        if (!t || !this.el.contains(t)) {
            /* clic sul resto della casella episodio: come il pulsante principale */
            var row = U.closest(e.target, '.ep-row');
            if (row && this.el.contains(row) && this.loaded) {
                var rid = row.getAttribute('data-ep-id');
                if (rid) { this.playEp(rid, false); }
            }
            return;
        }
        var act = t.getAttribute('data-act');
        if (act === 'retry') {
            this.loaded = false; this.error = null;
            this.renderSkeleton();
            this.load();
            return;
        }
        if (act === 'back') { STV.Router.back(); return; }
        if (!this.loaded) { return; }
        if (act === 'fav') { this.toggleFavorite(t); return; }
        if (act === 'season') {
            var s = parseInt(t.getAttribute('data-season'), 10);
            if (!isNaN(s)) { this.selectSeason(s, true); }
            return;
        }
        if (act === 'ep-play') {
            this.playEp(t.getAttribute('data-ep-id'), true);
        } else if (act === 'ep-resume') {
            this.playEp(t.getAttribute('data-ep-id'), false);
        }
    };

    SP.handleKey = function (code) {
        if (code === KEY.BLUE && this.loaded) {
            var b = this.el.querySelector('[data-act="fav"]');
            if (b) { this.toggleFavorite(b); }
            return true;
        }
        return false;
    };

    /* ---------------- CARICAMENTO / CICLO DI VITA ---------------- */
    SP.load = function () {
        var self = this, token = ++this.token;
        Data.getSeriesInfo(this.id, function (err, data) {
            if (token !== self.token || self.destroyed) { return; }
            if (err) { self.error = err; self.renderError(); return; }
            self.seasons = (data && data.seasons) || [];
            self.rawInfo = (data && data.info) || {};
            self.render();
        });
    };

    SP.onShow = function (params, mode) {
        this.destroyed = false;
        this.loaded = false;
        this.error = null;
        this.seasons = null;
        this.rawInfo = null;
        this.el.addEventListener('click', this._onClick);
        STV.Events.on('resume:changed', this._onResume);
        STV.Events.on('player:closed', this._onClosed);
        this.renderSkeleton();
        this.load();
    };

    SP.onHide = function () { /* il player puo' sovrapporsi: la vista resta montata */ };

    SP.onDestroy = function () {
        this.destroyed = true;
        this.token++;
        this.el.removeEventListener('click', this._onClick);
        STV.Events.off('resume:changed', this._onResume);
        STV.Events.off('player:closed', this._onClosed);
    };

    STV.Views = STV.Views || {};
    STV.Views.seriesdetail = function (params) { return new SeriesDetail(params); };

})(window, document);
