/* Stream TV - details-movie.js : pagina dettagli Film con metadati, ripresa e preferiti */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Data = STV.Data, Store = STV.Store, UI = STV.UI, Player = STV.Player;
    var esc = U.escapeHtml;

    function MovieDetail(params) {
        params = params || {};
        this.el = document.createElement('div');
        this.el.className = 'view detail-view movie-detail view-hidden';
        this.activeNav = 'movies';
        this.topbarTitle = 'Dettaglio Film';
        this.managesFocus = true;
        this.params = params;
        this.id = String(params.id !== undefined ? params.id : (params.item ? params.item.id : ''));
        this.movie = params.item || { id: this.id, name: 'Film', icon: '' };
        this.info = null;
        this.list = params.list || null;
        this.index = (typeof params.index === 'number') ? params.index : -1;
        this.loaded = false;
        this.error = null;
        this.token = 0;
        this.actionsHtml = '';
        var self = this;
        this._onResume = function () {
            if (Player.active) { self._dirty = true; return; }
            self.refreshActions();
        };
        this._onClosed = function () {
            if (self._dirty) { self._dirty = false; if (!self.destroyed) { self.refreshActions(); } }
        };
        this._onClick = function (e) { self.onClick(e); };
    }
    var MP = MovieDetail.prototype;

    MP.renderSkeleton = function () {
        this.el.innerHTML = '<div class="detail-bg"></div><div class="detail-shade"></div>' +
            '<div class="detail-loading">' + UI.spinner('Caricamento dettagli...') + '</div>';
    };

    MP.renderError = function () {
        var msg = (this.error && this.error.message) ? this.error.message : 'Impossibile caricare i dettagli del film.';
        this.el.innerHTML = '<div class="detail-bg"></div><div class="detail-shade"></div>' +
            '<div class="detail-error">' + UI.empty('info', 'Dettagli non disponibili', msg) +
            '<div class="state-actions">' +
                '<button type="button" class="btn btn-primary focusable" data-act="retry">' + Icons.get('refresh') + '<span>Riprova</span></button>' +
                '<button type="button" class="btn focusable" data-act="back">' + Icons.get('back') + '<span>Indietro</span></button>' +
            '</div></div>';
        var b = this.el.querySelector('[data-act="retry"]');
        if (b) { Focus.set(b, true); }
    };

    MP.render = function () {
        var info = this.info || {}, m = this.movie;
        var title = info.title || m.name || 'Film';
        var orig = info.originalTitle && info.originalTitle.toLowerCase() !== String(title).toLowerCase() ? info.originalTitle : '';
        var poster = info.poster || m.icon || '';
        var backdrop = info.backdrop || poster;
        var year = info.year || m.year || '';
        var heading = title;
        if (year && String(title).indexOf(String(year)) === -1) { heading = title + ' (' + year + ')'; }
        var chips = [];
        if (info.rating) { chips.push('<span class="chip chip-rating">' + Icons.get('starFill') + '<span>' + esc(info.rating) + '</span></span>'); }
        if (year) { chips.push('<span class="chip">' + esc(String(year)) + '</span>'); }
        if (info.durationText) { chips.push('<span class="chip">' + esc(info.durationText) + '</span>'); }
        if (info.country) { chips.push('<span class="chip">' + esc(info.country) + '</span>'); }
        if (info.age) { chips.push('<span class="chip">' + esc(info.age) + '</span>'); }
        if (Store.isWatched('movie:' + this.id)) { chips.push('<span class="chip chip-ok">' + Icons.get('check') + '<span>Già visto</span></span>'); }
        var genres = String(info.genre || '').split(/[,/]/), gh = '', i, g;
        for (i = 0; i < genres.length; i++) {
            g = U.trim(genres[i]);
            if (g) { gh += '<span class="genre">' + esc(g) + '</span>'; }
        }
        var credits = '';
        if (info.director) { credits += '<div class="credit"><span class="credit-lbl">Regia</span><span class="credit-val">' + esc(info.director) + '</span></div>'; }
        if (info.cast) { credits += '<div class="credit"><span class="credit-lbl">Cast</span><span class="credit-val">' + esc(info.cast) + '</span></div>'; }
        var thumb = UI.thumb({ icon: poster, name: title, cls: 'thumb-detail', fallbackIcon: 'film' });

        this.el.innerHTML =
            '<div class="detail-bg"' + (backdrop ? ' style="background-image:url(&quot;' + esc(backdrop) + '&quot;)"' : '') + '></div>' +
            '<div class="detail-shade"></div>' +
            '<div class="detail-scroll scroll-y">' +
                '<div class="detail-hero">' +
                    '<div class="detail-poster">' + thumb + '</div>' +
                    '<div class="detail-info">' +
                        '<h1 class="detail-title">' + esc(heading) + '</h1>' +
                        (orig ? '<div class="detail-orig">' + esc(orig) + '</div>' : '') +
                        (chips.length ? '<div class="detail-chips">' + chips.join('') + '</div>' : '') +
                        (gh ? '<div class="detail-genres">' + gh + '</div>' : '') +
                        '<p class="detail-plot">' + esc(info.plot || 'Nessuna descrizione disponibile.') + '</p>' +
                        (credits ? '<div class="detail-credits">' + credits + '</div>' : '') +
                        '<div class="detail-actions" id="detail-actions"></div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        this.actionsEl = this.el.querySelector('#detail-actions');
        this.renderActions();
        this.loaded = true;
    };

    MP.renderActions = function () {
        if (!this.actionsEl) { return; }
        var resume = Store.getResume('movie:' + this.id);
        var hasResume = !!(resume && resume.pos >= 15);
        var fav = Store.isFav('movies', this.id);
        var h = '';
        if (hasResume) {
            var pct = (resume.dur > 0) ? Math.round(U.clamp(resume.pos / resume.dur, 0, 1) * 100) : 0;
            h += '<button type="button" class="btn btn-primary btn-lg focusable" data-act="restart">' + Icons.get('play') +
                '<span>Riproduci</span></button>';
            h += '<button type="button" class="btn btn-lg btn-resume focusable" data-act="resume">' + Icons.get('replay') +
                '<span>Riprendi da ' + U.formatTime(resume.pos) + (pct > 0 ? ' (' + pct + '%)' : '') + '</span></button>';
        } else {
            h += '<button type="button" class="btn btn-primary btn-lg focusable" data-act="play">' + Icons.get('play') +
                '<span>' + (Store.isWatched('movie:' + this.id) ? 'Guarda di nuovo' : 'Riproduci') + '</span></button>';
        }
        h += '<button type="button" class="btn btn-lg detail-fav focusable' + (fav ? ' is-on' : '') + '" data-act="fav">' +
            Icons.get(fav ? 'starFill' : 'star') + '<span>' + (fav ? 'Nei preferiti' : 'Aggiungi ai preferiti') + '</span></button>';
        this.actionsHtml = h;
        this.actionsEl.innerHTML = h;
    };

    MP.refreshActions = function () {
        if (!this.loaded || !this.actionsEl) { return; }
        var cur = Focus.current;
        var act = (cur && this.el.contains(cur)) ? cur.getAttribute('data-act') : null;
        this.renderActions();
        if (act && (act === 'fav' || act === 'play' || act === 'resume' || act === 'restart') && Player.active) {
            return; /* il player e' aperto: non toccare il focus */
        }
        if (act) {
            var b = this.actionsEl.querySelector('[data-act="' + act + '"]') || this.actionsEl.querySelector('.btn-primary') || this.actionsEl.querySelector('.btn');
            if (b) { Focus.set(b, true); }
        }
        var watchedChip = this.el.querySelector('.chip-ok');
        if (!watchedChip && Store.isWatched('movie:' + this.id) && this.loaded && !Player.active) {
            var chipsEl = this.el.querySelector('.detail-chips');
            if (chipsEl) { chipsEl.insertAdjacentHTML('beforeend', '<span class="chip chip-ok">' + Icons.get('check') + '<span>Già visto</span></span>'); }
        }
    };

    MP.onClick = function (e) {
        var b = U.closest(e.target, '[data-act]');
        if (!b || !this.el.contains(b)) { return; }
        var act = b.getAttribute('data-act');
        var self = this;
        if (act === 'retry') {
            this.loaded = false; this.error = null;
            this.renderSkeleton();
            this.load();
            return;
        }
        if (act === 'back') { STV.Router.back(); return; }
        if (!this.loaded) { return; }
        if (act === 'play') {
            Player.playMovie(this.favMovie(), this.info, 0, this.queueInfo());
        } else if (act === 'resume') {
            var r = Store.getResume('movie:' + this.id);
            Player.playMovie(this.favMovie(), this.info, (r ? r.pos : 0) * 1000, this.queueInfo());
        } else if (act === 'restart') {
            Store.removeResume('movie:' + this.id);
            Player.playMovie(this.favMovie(), this.info, 0, this.queueInfo());
        } else if (act === 'fav') {
            var now = Store.toggleFav('movies', this.favMovie());
            UI.toast(now ? 'Aggiunto ai preferiti' : 'Rimosso dai preferiti');
            this.renderActions();
            var fb = this.actionsEl.querySelector('[data-act="fav"]');
            if (fb) { Focus.set(fb, true); }
        }
    };

    MP.handleKey = function (code) {
        if (code === STV.KEY.BLUE && this.loaded && !Player.active) {
            var b = this.actionsEl && this.actionsEl.querySelector('[data-act="fav"]');
            if (b) { b.click(); }
            return true;
        }
        return false;
    };

    MP.favMovie = function () {
        var m = this.movie, info = this.info || {};
        return {
            id: this.id, name: info.title || m.name || 'Film', icon: info.poster || m.icon || '',
            categoryId: m.categoryId || '', year: info.year || m.year || '', ext: info.ext || m.ext || 'mp4', url: m.url || ''
        };
    };

    /* elenco di provenienza (catalogo, preferiti o ricerca) per CH+ / CH- nel player */
    MP.queueInfo = function () {
        var list = this.list, idx = this.index, i;
        if (!list || !list.length) { return null; }
        if (idx < 0 || idx >= list.length || !list[idx] || String(list[idx].id) !== String(this.id)) {
            idx = -1;
            for (i = 0; i < list.length; i++) {
                if (list[i] && String(list[i].id) === String(this.id)) { idx = i; break; }
            }
        }
        if (idx < 0) { return null; }
        return { list: list, index: idx };
    };

    MP.load = function () {
        var self = this, token = ++this.token;
        Data.getMovieInfo(this.id, function (err, info) {
            if (token !== self.token || self.destroyed) { return; }
            if (err) {
                self.error = err;
                self.renderError();
                return;
            }
            self.info = info;
            var cur = Focus.current, hadOutside = !!(cur && document.body.contains(cur) && !self.el.contains(cur));
            self.render();
            if (hadOutside) { return; }
            var b = self.actionsEl.querySelector('[data-act="play"]') || self.actionsEl.querySelector('[data-act="restart"]') || self.actionsEl.querySelector('[data-act="resume"]');
            if (b) { Focus.set(b, true); }
        });
    };

    MP.onShow = function () {
        this.el.addEventListener('click', this._onClick);
        STV.Events.on('resume:changed', this._onResume);
        STV.Events.on('player:closed', this._onClosed);
        this.renderSkeleton();
        this.load();
    };

    MP.onHide = function () { /* il player puo' sovrapporsi: la vista resta montata */ };

    MP.onDestroy = function () {
        this.destroyed = true;
        this.token++;
        this.el.removeEventListener('click', this._onClick);
        STV.Events.off('resume:changed', this._onResume);
        STV.Events.off('player:closed', this._onClosed);
    };

    STV.Views.movie = function (params) { return new MovieDetail(params); };

})(window, document);
