/* Stream TV - views/profile.js : profilo, account, preferiti, cronologia, gestione profili */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Store = STV.Store, Data = STV.Data, UI = STV.UI, Player = STV.Player;
    var esc = U.escapeHtml;

    var APP_VERSION = '1.0.1';

    function ProfileView() {
        this.el = document.createElement('div');
        this.el.className = 'view profile-view view-hidden';
        this.activeNav = 'profile';
        this.built = false;
        this.started = false;
        this.listening = false;
        this._dirty = false;
        this.entries = [];
        var self = this;
        this._onClick = function (e) { self.onClick(e); };
        this._onResume = function () {
            if (!self.started) { return; }
            if (Player.active) { self._dirty = true; return; }
            self.refreshResume();
            self.refreshStats();
        };
        this._onFavs = function () {
            if (!self.started) { return; }
            self.refreshFavs();
            self.refreshStats();
        };
        this._onClosed = function () {
            if (self._dirty) {
                self._dirty = false;
                if (self.started) { self.refreshResume(); self.refreshStats(); }
            }
        };
    }
    var PP = ProfileView.prototype;

    PP.build = function () {
        this.el.innerHTML =
            '<div class="profile-wrap scroll-y">' +
                '<div class="profile-head">' +
                    '<div class="profile-avatar" id="pf-avatar"></div>' +
                    '<div class="profile-id">' +
                        '<div class="profile-eyebrow">Profilo attivo</div>' +
                        '<h1 class="profile-name" id="pf-name"></h1>' +
                        '<div class="profile-type" id="pf-type"></div>' +
                    '</div>' +
                    '<div class="profile-head-actions">' +
                        '<button type="button" class="btn btn-lg focusable" data-act="switch">' + Icons.get('user') + '<span>Cambia profilo</span></button>' +
                        '<button type="button" class="btn btn-lg btn-primary focusable" data-act="add">' + Icons.get('plus') + '<span>Nuovo profilo</span></button>' +
                    '</div>' +
                '</div>' +
                '<div class="profile-grid">' +
                    '<section class="pf-card">' +
                        '<div class="pf-card-head">' + Icons.get('server') + '<span>Account</span></div>' +
                        '<div class="pf-rows" id="pf-account"></div>' +
                    '</section>' +
                    '<section class="pf-card">' +
                        '<div class="pf-card-head">' + Icons.get('list') + '<span>Attività</span></div>' +
                        '<div class="pf-rows" id="pf-stats"></div>' +
                    '</section>' +
                '</div>' +
                '<section class="pf-section">' +
                    '<div class="pf-sec-head"><h2 class="pf-sec-title">' + Icons.get('clock') + '<span>Continua a guardare</span></h2>' +
                    '<span class="pf-sec-count" id="pf-res-count"></span></div>' +
                    '<div class="pf-resume" id="pf-resume"></div>' +
                '</section>' +
                '<section class="pf-section">' +
                    '<div class="pf-sec-head"><h2 class="pf-sec-title">' + Icons.get('starFill') + '<span>Preferiti</span></h2></div>' +
                    '<div class="pf-favs" id="pf-favs"></div>' +
                '</section>' +
                '<section class="pf-section">' +
                    '<div class="pf-sec-head"><h2 class="pf-sec-title">' + Icons.get('sliders') + '<span>Dati e applicazione</span></h2></div>' +
                    '<div class="pf-actions">' +
                        '<button type="button" class="btn focusable" data-act="clear-resume">' + Icons.get('clock') + '<span>Cancella "Continua a guardare"</span></button>' +
                        '<button type="button" class="btn focusable" data-act="clear-watched">' + Icons.get('eye') + '<span>Azzera i contenuti già visti</span></button>' +
                        '<button type="button" class="btn focusable" data-act="clear-favs">' + Icons.get('star') + '<span>Rimuovi tutti i preferiti</span></button>' +
                        '<button type="button" class="btn focusable" data-act="settings">' + Icons.get('sliders') + '<span>Apri Impostazioni</span></button>' +
                    '</div>' +
                    '<div class="pf-appinfo" id="pf-appinfo"></div>' +
                '</section>' +
            '</div>';
        this.el.addEventListener('click', this._onClick);
        this.els = {
            avatar: this.el.querySelector('#pf-avatar'),
            name: this.el.querySelector('#pf-name'),
            type: this.el.querySelector('#pf-type'),
            account: this.el.querySelector('#pf-account'),
            stats: this.el.querySelector('#pf-stats'),
            resCount: this.el.querySelector('#pf-res-count'),
            resume: this.el.querySelector('#pf-resume'),
            favs: this.el.querySelector('#pf-favs'),
            appinfo: this.el.querySelector('#pf-appinfo')
        };
        this.built = true;
    };

    /* ---------------- INTESTAZIONE / ACCOUNT ---------------- */
    PP.rowHtml = function (label, valueHtml) {
        return '<div class="pf-row"><span class="pf-lbl">' + esc(label) + '</span><span class="pf-val">' + valueHtml + '</span></div>';
    };

    PP.refreshHeader = function () {
        var p = Data.profile || Store.getActiveProfile() || {};
        var ui = Data.userInfo || {};
        var isM = p.type === 'm3u';
        var name = p.name || ui.username || (isM ? 'Playlist M3U' : 'Utente');
        this.els.avatar.className = 'profile-avatar ' + UI.gradClass(name);
        this.els.avatar.innerHTML = esc(UI.initials(name));
        this.els.name.innerHTML = esc(name);
        this.els.type.innerHTML = Icons.get(isM ? 'link' : 'server') + '<span>' + (isM ? 'Playlist M3U' : 'Xtream Codes') + '</span>';

        var h = '', rows = [];
        if (isM) {
            var cnt = ui._counts || {};
            var cached = !!Store.getPlaylist(p.id);
            rows.push(['Tipo', 'Playlist M3U (formato TS)']);
            rows.push(['Canali Live', String(cnt.live || 0)]);
            rows.push(['Film', String(cnt.movies || 0)]);
            rows.push(['Serie TV', String(cnt.series || 0)]);
            rows.push(['Cache locale', cached ? 'Playlist salvata sul dispositivo' : 'In memoria (non salvata)']);
            rows.push(['URL playlist', '<span class="pf-url" title="' + esc(p.url || '') + '">' + esc(p.url || '') + '</span>']);
        } else {
            var status = String(ui.status || '');
            var active = status.toLowerCase() === 'active';
            rows.push(['Stato', '<span class="pf-badge ' + (active ? 'ok' : 'warn') + '">' + esc(active ? 'Attivo' : (status || 'Sconosciuto')) + '</span>']);
            var expMs = U.parseServerDate(ui.exp_date) || (parseInt(ui.exp_date, 10) > 1000000000 ? parseInt(ui.exp_date, 10) * 1000 : 0);
            if (!ui.exp_date || String(ui.exp_date).indexOf('0000') === 0 || parseInt(ui.exp_date, 10) === 0) {
                rows.push(['Scadenza', 'Illimitata']);
            } else if (expMs) {
                var days = Math.ceil((expMs - Date.now()) / 86400000);
                var expTxt = U.formatDateTimeIt(Math.floor(expMs / 1000));
                if (expMs < Date.now()) { rows.push(['Scadenza', '<span class="pf-badge danger">Scaduto</span> ' + esc(expTxt)]); }
                else { rows.push(['Scadenza', esc(expTxt) + '<span class="pf-soft"> · tra ' + days + (days === 1 ? ' giorno' : ' giorni') + '</span>']); }
            } else {
                rows.push(['Scadenza', esc(String(ui.exp_date))]);
            }
            var maxC = ui.max_connections !== undefined && ui.max_connections !== null && ui.max_connections !== '' ? String(ui.max_connections) : '∞';
            var actC = ui.active_cons !== undefined && ui.active_cons !== null && ui.active_cons !== '' ? String(ui.active_cons) : '0';
            rows.push(['Connessioni', actC + ' attive / ' + maxC + ' massime']);
            rows.push(['Utente', esc(ui.username || p.username || '')]);
            rows.push(['Server', '<span class="pf-url">' + esc(U.normalizeHost(p.host || '')) + '</span>']);
        }
        var i;
        for (i = 0; i < rows.length; i++) { h += this.rowHtml(rows[i][0], rows[i][1]); }
        this.els.account.innerHTML = h;
        this.refreshStats();
    };

    PP.refreshStats = function () {
        if (!this.els) { return; }
        var favL = Store.getFavs('live').length, favM = Store.getFavs('movies').length, favS = Store.getFavs('series').length;
        var res = Store.listResume().length, seen = Store.countWatched();
        var h = this.rowHtml('Preferiti', favL + ' live · ' + favM + ' film · ' + favS + ' serie TV') +
            this.rowHtml('Da riprendere', res + (res === 1 ? ' titolo' : ' titoli')) +
            this.rowHtml('Già visti', seen + (seen === 1 ? ' titolo' : ' titoli')) +
            this.rowHtml('Profili salvati', String(Store.getProfiles().length));
        this.els.stats.innerHTML = h;
        this.els.appinfo.innerHTML = '<span class="pf-app-name">' + Icons.get('play') + 'Stream<b>TV</b></span>' +
            '<span class="pf-app-ver">Versione ' + APP_VERSION + ' · App IPTV per Samsung Tizen TV (Tizen 2.3 e successivi)</span>' +
            '<span class="pf-app-note">Riproduzione tramite AVPlay sui televisori Samsung, fallback HTML5 nel browser. I dati di profili, preferiti e cronologia restano sul dispositivo.</span>';
    };

    /* ---------------- CONTINUA A GUARDARE ---------------- */
    PP.resumeRowHtml = function (entry, idx) {
        var s = entry.snap || {}, isMovie = entry.kind === 'movie';
        var title = isMovie ? (s.title || 'Film') : (s.seriesName || 'Serie TV');
        var sub = isMovie ? ('Film' + (s.year ? ' · ' + s.year : '')) : ('Stagione ' + s.season + ' · Episodio ' + s.epNum + (s.epTitle ? ' · ' + s.epTitle : ''));
        var poster = isMovie ? (s.poster || '') : (s.epImage || s.poster || '');
        var dur = entry.dur || 0, pos = entry.pos || 0;
        var pct = dur > 0 ? U.clamp(pos / dur, 0, 1) * 100 : 0;
        var left = dur > 0 ? Math.max(0, dur - pos) : 0;
        var thumb = UI.thumb({ icon: poster, name: title, cls: 'thumb-16x9', fallbackIcon: isMovie ? 'film' : 'series' });
        return '<div class="pf-res-row focusable" role="button" data-idx="' + idx + '" data-key="' + esc(entry.key || '') + '">' +
            '<div class="pf-res-thumb">' + thumb + '</div>' +
            '<div class="pf-res-main">' +
                '<div class="pf-res-title">' + esc(title) + '</div>' +
                '<div class="pf-res-sub">' + esc(sub) + '</div>' +
                '<div class="pf-res-bar"><div style="width:' + pct.toFixed(1) + '%"></div></div>' +
            '</div>' +
            '<div class="pf-res-side"><span class="pf-res-pos">' + U.formatTime(pos) + '</span>' +
            '<span class="pf-res-left">' + (left > 0 ? 'mancano ' + U.formatDuration(left) : 'in corso') + '</span>' +
            '<span class="pf-res-go">' + Icons.get('chevRight') + '</span></div>' +
            '</div>';
    };

    PP.refreshResume = function () {
        if (!this.els) { return; }
        var list = Store.listResume();
        var oldFocus = Focus.current, hadFocus = false, focusKey = null, focusIdx = 0;
        if (oldFocus && this.els.resume.contains(oldFocus)) {
            hadFocus = true;
            var row = U.closest(oldFocus, '.pf-res-row');
            if (row) {
                focusKey = row.getAttribute('data-key');
                focusIdx = parseInt(row.getAttribute('data-idx'), 10) || 0;
            }
        }
        this.entries = list.slice(0, 20);
        var h = '', i;
        if (!this.entries.length) {
            h = '<div class="pf-empty-line">' + Icons.get('clock') + '<span>Nessun contenuto da riprendere. Avvia un film o un episodio e lo troverai qui.</span></div>';
            this.els.resCount.innerHTML = '';
        } else {
            for (i = 0; i < this.entries.length; i++) { h += this.resumeRowHtml(this.entries[i], i); }
            this.els.resCount.innerHTML = this.entries.length + (this.entries.length === 1 ? ' titolo' : ' titoli') +
                (list.length > this.entries.length ? ' · ultimi ' + this.entries.length : '');
        }
        this.els.resume.innerHTML = h;
        if (hadFocus) {
            var rows = this.els.resume.querySelectorAll('.pf-res-row'), target = null, j;
            if (rows.length) {
                if (focusKey) {
                    for (j = 0; j < rows.length; j++) { if (rows[j].getAttribute('data-key') === focusKey) { target = rows[j]; break; } }
                }
                if (!target) { target = rows[Math.min(focusIdx, rows.length - 1)]; }
                if (target) { Focus.set(target, true); }
            } else {
                var sw = this.el.querySelector('[data-act="switch"]');
                if (sw) { Focus.set(sw, true); }
            }
        }
    };

    /* ---------------- PREFERITI ---------------- */
    PP.refreshFavs = function () {
        if (!this.els) { return; }
        var kinds = [
            { kind: 'live', label: 'Canali Live', icon: 'tv' },
            { kind: 'movies', label: 'Film', icon: 'film' },
            { kind: 'series', label: 'Serie TV', icon: 'series' }
        ];
        var h = '', i, j, list, max = 8;
        for (i = 0; i < kinds.length; i++) {
            list = Store.getFavs(kinds[i].kind);
            h += '<div class="pf-fav-group">' +
                '<div class="pf-fav-head">' + Icons.get(kinds[i].icon) + '<span>' + kinds[i].label + '</span><span class="pf-fav-n">' + list.length + '</span></div>';
            if (!list.length) {
                h += '<div class="pf-fav-empty">Nessun preferito</div>';
            } else {
                h += '<div class="pf-fav-list">';
                for (j = 0; j < list.length && j < max; j++) { h += '<span class="pf-pill">' + esc(list[j].name || 'Senza titolo') + '</span>'; }
                if (list.length > max) { h += '<span class="pf-pill pf-pill-more">+' + (list.length - max) + '</span>'; }
                h += '</div>';
            }
            h += '</div>';
        }
        this.els.favs.innerHTML = h;
    };

    /* ---------------- AZIONI ---------------- */
    PP.openSwitch = function () {
        var list = Store.getProfiles(), active = Store.getActiveProfile(), h = '<div class="modal-profiles">', i, p;
        for (i = 0; i < list.length; i++) {
            p = list[i];
            var isM = p.type === 'm3u';
            var isAct = !!(active && active.id === p.id);
            h += '<div class="modal-profile focusable' + (isAct ? ' is-active' : '') + '" role="button" data-pid="' + esc(p.id) + '">' +
                '<span class="mp-ico">' + Icons.get(isM ? 'link' : 'server') + '</span>' +
                '<span class="mp-main"><span class="mp-name">' + esc(p.name || (isM ? 'Playlist M3U' : p.username || 'Profilo')) + '</span>' +
                '<span class="mp-sub">' + (isM ? 'Playlist M3U' : 'Xtream Codes · ' + esc(U.normalizeHost(p.host || ''))) + '</span></span>' +
                (isAct ? '<span class="mp-tag">Attivo</span>' : '<span class="mp-go">' + Icons.get('chevRight') + '</span>') +
                '</div>';
        }
        h += '</div>';
        UI.open({
            title: 'Cambia profilo',
            html: h,
            className: 'modal-wide',
            buttons: [
                { label: 'Annulla', onClick: function (box, modal) { modal.close(); } },
                { label: 'Nuovo profilo', primary: true, icon: 'plus', onClick: function (box, modal) { modal.close(); STV.App.showSetup({ addMode: true }); } }
            ],
            onMount: function (box, modal) {
                box.addEventListener('click', function (e) {
                    var row = U.closest(e.target, '.modal-profile');
                    if (!row) { return; }
                    var id = row.getAttribute('data-pid');
                    if (active && id === active.id) { modal.close(); return; }
                    var p = Store.getProfile(id);
                    if (!p) { return; }
                    modal.close(true);
                    STV.App.startSession(p, { from: 'profile' });
                });
            }
        });
    };

    PP.onClick = function (e) {
        var t = U.closest(e.target, '[data-act]');
        if (t && this.el.contains(t)) {
            var act = t.getAttribute('data-act');
            var self = this;
            if (act === 'switch') { this.openSwitch(); return; }
            if (act === 'add') { STV.App.showSetup({ addMode: true }); return; }
            if (act === 'settings') { STV.Router.go('settings'); return; }
            if (act === 'clear-resume') {
                UI.confirm({
                    title: 'Cancella "Continua a guardare"',
                    message: 'Vuoi rimuovere tutti i titoli da riprendere? I film e gli episodi non verranno segnati come visti.',
                    okText: 'Cancella', cancelText: 'Annulla', danger: true,
                    onOk: function () { Store.clearResume(); UI.toast('Elenco "Continua a guardare" svuotato'); }
                });
                return;
            }
            if (act === 'clear-watched') {
                UI.confirm({
                    title: 'Azzera contenuti visti',
                    message: 'Vuoi rimuovere l\'elenco dei film e degli episodi già visti?',
                    okText: 'Azzera', cancelText: 'Annulla', danger: true,
                    onOk: function () { Store.clearWatched(); UI.toast('Elenco dei contenuti visti azzerato'); }
                });
                return;
            }
            if (act === 'clear-favs') {
                UI.confirm({
                    title: 'Rimuovi tutti i preferiti',
                    message: 'Vuoi rimuovere tutti i canali, i film e le serie TV dai preferiti?',
                    okText: 'Rimuovi', cancelText: 'Annulla', danger: true,
                    onOk: function () { Store.clearFavs(); UI.toast('Preferiti rimossi'); }
                });
                return;
            }
        }
        var row = U.closest(e.target, '.pf-res-row');
        if (row && this.els.resume.contains(row)) {
            var idx = parseInt(row.getAttribute('data-idx'), 10);
            var entry = this.entries[idx];
            if (entry) { Player.resumeFromEntry(entry); }
        }
    };

    PP.defaultFocus = function () {
        return this.el.querySelector('[data-act="switch"]');
    };

    PP.onShow = function (params, mode) {
        if (!this.built) { this.build(); }
        if (!this.listening) {
            this.listening = true;
            STV.Events.on('resume:changed', this._onResume);
            STV.Events.on('favs:changed', this._onFavs);
            STV.Events.on('player:closed', this._onClosed);
        }
        this.started = true;
        this.refreshHeader();
        this.refreshResume();
        this.refreshFavs();
    };

    PP.onHide = function () { this.started = false; };

    PP.onDestroy = function () {
        this.started = false;
        this.listening = false;
        STV.Events.off('resume:changed', this._onResume);
        STV.Events.off('favs:changed', this._onFavs);
        STV.Events.off('player:closed', this._onClosed);
    };

    STV.Views = STV.Views || {};
    STV.Views.profile = function () { return new ProfileView(); };

})(window, document);
