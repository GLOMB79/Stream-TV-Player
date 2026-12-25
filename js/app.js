/* Stream TV - app.js : router, topbar, sessione, avvio, tasti Tizen */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Store = STV.Store, Data = STV.Data, UI = STV.UI, Player = STV.Player, KEY = STV.KEY;
    var esc = U.escapeHtml;

    function $(id) { return document.getElementById(id); }
    function logErr(e) { if (window.console && console.error) { console.error(e); } }

    var KEEP = { home: 1, live: 1, movies: 1, series: 1, search: 1, profile: 1, settings: 1 };

    var TITLES = {
        home: 'Home', live: 'Live TV', movies: 'Film', series: 'Serie TV',
        search: 'Cerca', profile: 'Profilo', settings: 'Impostazioni'
    };

    var DAYS = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
    var MONTHS = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];

    function topDate() {
        var d = new Date();
        return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ', ' + U.formatClock(d);
    }

    function userLabel() {
        var p = Data.profile || Store.getActiveProfile() || {};
        var ui = Data.userInfo || {};
        var isM = p.type === 'm3u';
        var name = ui.username || p.username || p.name || (isM ? 'Playlist M3U' : 'Utente');
        var exp = 'Playlist M3U';
        if (!isM) {
            var raw = ui.exp_date;
            if (!raw || String(raw).indexOf('0000') === 0 || parseInt(raw, 10) === 0) {
                exp = 'Scadenza Illimitata';
            } else {
                var ms = U.parseServerDate(raw) || (parseInt(raw, 10) > 1000000000 ? parseInt(raw, 10) * 1000 : 0);
                if (!ms) { exp = 'Scadenza ' + String(raw); }
                else if (ms < Date.now()) { exp = 'Scadenza scaduta'; }
                else { exp = 'Scadenza ' + U.formatDateIt(Math.floor(ms / 1000)); }
            }
        }
        return 'User ' + name + ' · ' + exp;
    }

    /* ================================================================== *
     *  ROUTER
     * ================================================================== */
    var Router = {
        factories: {},
        instances: {},
        saved: {},
        current: null,
        currentInst: null,
        detail: null,
        content: null,
        topbar: null,
        initialized: false,

        register: function (name, factory) { this.factories[name] = factory; },

        init: function () {
            if (this.initialized) { return; }
            this.initialized = true;
            this.content = $('content');
            this.topbar = $('topbar');
            this.buildTopbar();
            var self = this;
            this.topbar.addEventListener('click', function (e) {
                var act = U.closest(e.target, '[data-act]');
                if (act && self.topbar.contains(act)) {
                    self.onTopbarAction(act.getAttribute('data-act'));
                    return;
                }
                var t = U.closest(e.target, '[data-route]');
                if (t && self.topbar.contains(t)) { self.go(t.getAttribute('data-route')); }
            });
        },

        buildTopbar: function () {
            var h = '<div class="tb-home" id="tb-home">' +
                    '<div class="tb-home-left">' +
                        '<div class="tb-logo" aria-label="StreamTV">' +
                            '<span class="tb-logo-ico"><img class="tb-logo-img" src="icon.png" alt=""></span>' +
                            '<span class="tb-logo-txt">Stream<span>TV</span></span></div>' +
                        '<span class="tb-date" id="tb-date"></span>' +
                        '<button type="button" class="tb-search focusable" data-act="search" title="Cerca">' +
                            Icons.get('search') + '<span class="sr-only">Cerca</span></button>' +
                    '</div>' +
                    '<div class="tb-home-right">' +
                        '<button type="button" class="tb-user focusable" data-act="profile" id="tb-user" title="Profilo"></button>' +
                        '<button type="button" class="tb-box focusable" data-act="settings" title="Impostazioni">' + Icons.get('gear') + '</button>' +
                        '<button type="button" class="tb-logout focusable" data-act="logout">' + Icons.get('logout') + '<span>LogOut</span></button>' +
                        '<button type="button" class="tb-box focusable" data-act="power" title="Esci">' + Icons.get('power') + '</button>' +
                    '</div>' +
                '</div>' +
                '<div class="tb-page hidden" id="tb-page">' +
                    '<button type="button" class="tb-back focusable" data-act="back" data-nav-right=".tb-searchbox">' +
                        Icons.get('back') + '<span>Indietro</span></button>' +
                    '<div class="tb-title" id="tb-title"></div>' +
                    '<div class="tb-page-right" id="tb-page-right">' +
                        '<button type="button" class="tb-searchbox focusable" data-act="search" data-nav-left=".tb-back">' +
                            '<span>Cerca...</span></button>' +
                    '</div>' +
                '</div>';
            this.topbar.innerHTML = h;
            this.updateChrome();
        },

        onTopbarAction: function (act) {
            if (act === 'search') {
                if (this.current !== 'search' || this.detail) { this.go('search'); }
            }
            else if (act === 'profile') { this.go('profile'); }
            else if (act === 'settings') { this.go('settings'); }
            else if (act === 'logout') { App.logout(); }
            else if (act === 'power') { App.confirmExit(); }
            else if (act === 'back') { this.back(); }
        },

        updateChrome: function () {
            var date = $('tb-date');
            if (date) { date.innerHTML = esc(topDate()); }
            var user = $('tb-user');
            if (user) { user.innerHTML = esc(userLabel()); }

            var isHome = !this.detail && this.current === 'home';
            var main = $('view-main');
            if (main) { main.classList.toggle('is-home', isHome); }
            var home = $('tb-home'), page = $('tb-page');
            if (home) { home.classList.toggle('hidden', !isHome); }
            if (page) { page.classList.toggle('hidden', isHome); }

            var title = TITLES[this.current] || '';
            if (this.detail) {
                title = this.detail.inst.topbarTitle || (this.detail.name === 'movie' ? 'Dettaglio Film' : 'Dettaglio Serie');
            }
            var titleEl = $('tb-title');
            if (titleEl) { titleEl.innerHTML = esc(title); }

            var right = $('tb-page-right');
            var canSearch = !this.detail && (this.current === 'live' || this.current === 'movies' || this.current === 'series');
            if (right) { right.classList.toggle('hidden', !canSearch); }
        },

        getInst: function (name) {
            if (this.instances[name]) { return this.instances[name]; }
            var factory = this.factories[name];
            if (!factory) { return null; }
            var inst = factory();
            inst.routeName = name;
            this.instances[name] = inst;
            inst.el.classList.add('view-hidden');
            this.content.appendChild(inst.el);
            return inst;
        },

        saveFocus: function (name, inst) {
            if (Focus.current && inst.el.contains(Focus.current)) {
                this.saved[name] = Focus.current;
            }
        },

        hookView: function (inst) {
            if (inst && inst.onFocus) {
                Focus.afterFocus = function (el) { return inst.onFocus(el); };
            } else {
                Focus.afterFocus = null;
            }
            if (inst && inst.handleKey) {
                Focus.viewKey = function (code, e) { return inst.handleKey(code, e); };
            } else {
                Focus.viewKey = null;
            }
            if (inst && inst.handleLongPress) {
                Focus.viewLongPress = function (el) { return inst.handleLongPress(el); };
            } else {
                Focus.viewLongPress = null;
            }
        },

        restoreFocus: function (name, inst) {
            var el = this.saved[name];
            if (el && document.body.contains(el) && inst.el.contains(el) && Focus.visible(el)) {
                Focus.set(el, true);
                return;
            }
            if (inst.managesFocus) { return; }
            var target = inst.defaultFocus ? inst.defaultFocus() : null;
            if (target && inst.el.contains(target) && Focus.visible(target)) {
                Focus.set(target, true);
                return;
            }
            var cands = inst.el.querySelectorAll('.focusable'), i;
            for (i = 0; i < cands.length; i++) {
                if (Focus.visible(cands[i]) && !Focus.isDisabled(cands[i])) { Focus.set(cands[i], true); return; }
            }
            Focus.focusFirst();
        },

        go: function (name, params) {
            if (!this.factories[name]) { return; }
            if (KEEP[name]) { this.showKeep(name, params || {}); }
            else { this.showDetail(name, params || {}); }
        },

        showKeep: function (name, params) {
            var prev = this.current, prevInst = this.currentInst, fromDetail = false;
            if (this.detail) {
                fromDetail = true;
                this.destroyDetail();
            }
            if (prev === name && prevInst && !fromDetail && !prevInst.el.classList.contains('view-hidden')) {
                this.updateChrome();
                return;
            }
            if (prevInst && !fromDetail) {
                this.saveFocus(prev, prevInst);
                prevInst.el.classList.add('view-hidden');
                if (prevInst.onHide) { try { prevInst.onHide(); } catch (e) { logErr(e); } }
                Focus.blur();
            }
            var inst = this.getInst(name);
            if (!inst) { return; }
            this.current = name;
            this.currentInst = inst;
            this.updateChrome();
            inst.el.classList.remove('view-hidden');
            this.hookView(inst);
            var existed = !!inst._shown;
            inst._shown = true;
            if (inst.onShow) { try { inst.onShow(params || {}, existed ? 'restore' : 'initial'); } catch (e2) { logErr(e2); } }
            this.restoreFocus(name, inst);
        },

        showDetail: function (name, params) {
            if (this.detail) { this.destroyDetail(); }
            var from = this.current, fromInst = this.currentInst;
            if (fromInst) {
                this.saveFocus(from, fromInst);
                fromInst.el.classList.add('view-hidden');
                if (fromInst.onHide) { try { fromInst.onHide(); } catch (e) { logErr(e); } }
            }
            Focus.blur();
            var inst = this.factories[name](params);
            inst.routeName = name;
            this.detail = { name: name, inst: inst, from: from };
            inst.el.classList.remove('view-hidden');
            this.content.appendChild(inst.el);
            this.current = name;
            this.currentInst = inst;
            this.updateChrome();
            this.hookView(inst);
            if (inst.onShow) { try { inst.onShow(params, 'initial'); } catch (e2) { logErr(e2); } }
            this.restoreFocus(name, inst);
        },

        destroyDetail: function () {
            if (!this.detail) { return; }
            var d = this.detail;
            this.detail = null;
            try { if (d.inst.onDestroy) { d.inst.onDestroy(); } } catch (e) { logErr(e); }
            if (d.inst.el && d.inst.el.parentNode) { d.inst.el.parentNode.removeChild(d.inst.el); }
            Focus.blur();
        },

        popDetail: function () {
            if (!this.detail) { return false; }
            var d = this.detail;
            this.destroyDetail();
            var back = d.from || 'home';
            var inst = this.instances[back];
            if (!inst) {
                this.current = null; this.currentInst = null;
                this.showKeep(back, {});
                return true;
            }
            this.current = back;
            this.currentInst = inst;
            this.updateChrome();
            inst.el.classList.remove('view-hidden');
            this.hookView(inst);
            if (inst.onShow) { try { inst.onShow({}, 'restore'); } catch (e) { logErr(e); } }
            this.restoreFocus(back, inst);
            return true;
        },

        refreshCurrent: function () {
            var inst = this.currentInst;
            if (!inst) { return; }
            this.hookView(inst);
            this.restoreFocus(this.current, inst);
        },

        resetSession: function () {
            this.destroyDetail();
            var k, inst;
            for (k in this.instances) {
                if (this.instances.hasOwnProperty(k) && this.instances[k]) {
                    inst = this.instances[k];
                    try { if (inst.onDestroy) { inst.onDestroy(); } } catch (e) { logErr(e); }
                }
            }
            this.instances = {};
            this.saved = {};
            this.current = null;
            this.currentInst = null;
            this.detail = null;
            if (this.content) { this.content.innerHTML = ''; }
            Focus.viewKey = null;
            Focus.viewLongPress = null;
            Focus.afterFocus = null;
        },

        back: function () {
            if (this.detail) { this.popDetail(); return; }
            this.handleBack();
        },

        handleBack: function () {
            if (App.screen !== 'main') { App.onBack(); return; }
            if (this.detail) { this.popDetail(); return; }
            if (this.currentInst && this.currentInst.onBack) {
                var handled = false;
                try { handled = this.currentInst.onBack(); } catch (e) { logErr(e); }
                if (handled) { return; }
            }
            if (this.current && this.current !== 'home') { this.go('home'); return; }
            App.confirmExit();
        }
    };

    /* ================================================================== *
     *  APP
     * ================================================================== */
    var App = {
        screen: 'boot',
        setupInst: null,
        sessionToken: 0,
        mainFocus: null,
        addMode: false,
        authBusy: false,
        exitOpen: false,

        boot: function () {
            Focus.init();
            Router.init();
            App.registerTizenKeys();
            App.bindExitKey();
            App.setupInst = STV.Views.setup();
            $('view-setup').appendChild(App.setupInst.el);
            App.updateClock();
            setInterval(App.updateClock, 15000);
            var active = Store.getActiveProfile();
            if (active) {
                App.startSession(active, { boot: true });
            } else {
                App.showSetup({});
            }
        },

        updateClock: function () {
            Router.updateChrome();
        },

        registerTizenKeys: function () {
            var tv = window.tizen && window.tizen.tvinputdevice;
            if (!tv || typeof tv.registerKey !== 'function') { return; }
            var keys = ['MediaPlay', 'MediaPause', 'MediaStop', 'MediaPlayPause', 'MediaFastForward', 'MediaRewind',
                'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue', 'Info', 'Guide', 'ChannelUp', 'ChannelDown',
                'Tools', 'Menu', 'Exit', 'Enter', 'Return', 'Up', 'Down', 'Left', 'Right'];
            var i;
            for (i = 0; i < keys.length; i++) {
                try { tv.registerKey(keys[i]); } catch (e) { /* chiave non supportata su questo firmware */ }
            }
        },

        bindExitKey: function () {
            document.addEventListener('keydown', function (e) {
                var code = e.keyCode || e.which;
                if (code === KEY.EXIT && !Player.active) {
                    e.preventDefault();
                    App.confirmExit();
                }
            }, false);
        },

        confirmExit: function () {
            if (App.authBusy || App.exitOpen || UI._modal) { return; }
            App.exitOpen = true;
            UI.confirm({
                title: 'Uscire da Stream TV?',
                message: 'L\'app verrà chiusa e la riproduzione interrotta.',
                okText: 'Esci', cancelText: 'Annulla', okFirst: true,
                onOk: function () {
                    App.exitApp();
                },
                onClose: function () {
                    App.exitOpen = false;
                }
            });
        },

        exitApp: function () {
            if (Player.active) { Player.exit(); }
            try {
                if (window.tizen && window.tizen.application && window.tizen.application.getCurrentApplication) {
                    window.tizen.application.getCurrentApplication().exit();
                    return;
                }
            } catch (e) { /* fallback browser */ }
            try { window.close(); } catch (e2) { /* ignore */ }
            UI.toast('Chiusura non disponibile nel browser');
        },

        logout: function () {
            if (App.authBusy || App.exitOpen || UI._modal) { return; }
            UI.confirm({
                title: 'Uscire dall\'account?',
                message: 'Tornerai alla schermata di accesso. I profili salvati restano sul dispositivo.',
                okText: 'LogOut', cancelText: 'Annulla',
                onOk: function () {
                    App.showSetup({});
                }
            });
        },

        onBack: function () {
            if (App.authBusy) { return; }
            if (App.screen === 'setup') {
                if (App.addMode) { App.cancelSetup(); return; }
                App.confirmExit();
            }
        },

        /* ---------------- SETUP ---------------- */
        showSetup: function (opts) {
            opts = opts || {};
            var fromMain = App.screen === 'main';
            if (fromMain) {
                if (Focus.current && Router.currentInst && Router.currentInst.el.contains(Focus.current)) {
                    Router.saved[Router.current] = Focus.current;
                }
                App.mainFocus = Focus.current;
            }
            UI.close(true);
            App.authBusy = false;
            App.screen = 'setup';
            App.addMode = !!opts.addMode && fromMain;
            $('view-main').classList.add('hidden');
            $('view-setup').classList.remove('hidden');
            Focus.onKey = null;
            Focus.viewKey = null;
            Focus.viewLongPress = null;
            Focus.afterFocus = null;
            Focus.setRoot($('view-setup'));
            App.setupInst.onShow(opts);
        },

        cancelSetup: function () {
            App.screen = 'main';
            App.addMode = false;
            $('view-setup').classList.add('hidden');
            $('view-main').classList.remove('hidden');
            Focus.setRoot($('view-main'));
            Router.refreshCurrent();
        },

        /* ---------------- SESSIONE ---------------- */
        startSession: function (profile, opts) {
            opts = opts || {};
            var token = ++App.sessionToken;
            var from = opts.from || (App.screen === 'setup' ? 'setup' : App.screen);
            if (Player.active) { Player.exit(); }
            App.authBusy = true;
            var label = profile.type === 'm3u' ? 'Caricamento playlist M3U...' : '';
            UI.splash.show(label);
            var client = STV.Api.createClient(profile);
            client.auth(function (err, auth) {
                if (token !== App.sessionToken) { return; }
                App.authBusy = false;
                if (err) {
                    UI.splash.hide();
                    var msg = (err && err.message) ? err.message : 'Connessione non riuscita.';
                    if (from === 'setup' && App.screen === 'setup' && App.setupInst) {
                        App.setupInst.setBusy(false);
                        App.setupInst.showError(msg);
                    } else {
                        App.showSetup({ prefill: profile, error: msg, addMode: false });
                    }
                    return;
                }
                var saved = Store.saveProfile(profile);
                Store.setActive(saved.id);
                var liveProfile = Store.getProfile(saved.id) || saved;
                client.profile = liveProfile;
                if (client.kind === 'm3u' && client.data) {
                    try { Store.savePlaylist(liveProfile.id, client.data); } catch (e) { /* quota: resta in memoria */ }
                }
                Data.reset(client, auth);
                Data.profile = liveProfile;
                UI.close(true);
                App.showMain(liveProfile);
                Router.go('home');
                UI.splash.hide();
                Data.preload();
            });
        },

        showMain: function (profile) {
            App.screen = 'main';
            App.addMode = false;
            App.authBusy = false;
            Router.resetSession();
            $('view-setup').classList.add('hidden');
            $('view-main').classList.remove('hidden');
            Focus.onKey = null;
            Focus.viewKey = null;
            Focus.viewLongPress = null;
            Focus.afterFocus = null;
            Focus.setRoot($('view-main'));
            Router.updateChrome();
        }
    };

    STV.Router = Router;
    STV.App = App;

    /* ---------------- REGISTRAZIONE VISTE ---------------- */
    Router.register('home', STV.Views.home);
    Router.register('live', function () { return STV.Views.catalog('live'); });
    Router.register('movies', function () { return STV.Views.catalog('movies'); });
    Router.register('series', function () { return STV.Views.catalog('series'); });
    Router.register('search', STV.Views.search);
    Router.register('profile', STV.Views.profile);
    Router.register('settings', STV.Views.settings);
    Router.register('movie', STV.Views.movie);
    Router.register('seriesdetail', STV.Views.seriesdetail);
    Router.register('setup', STV.Views.setup);

    App.boot();

})(window, document);
