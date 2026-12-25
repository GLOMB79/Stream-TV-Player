/* Stream TV - views/setup.js : schermata iniziale (Xtream Codes / Playlist M3U, profili salvati) */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Store = STV.Store, UI = STV.UI;
    var esc = U.escapeHtml;

    function fieldHtml(id, label, icon, placeholder, hint) {
        return '<label class="setup-field" for="' + id + '">' +
            '<span class="setup-field-lbl">' + Icons.get(icon) + '<span>' + esc(label) + '</span></span>' +
            '<input id="' + id + '" class="setup-input focusable" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"' +
            ' placeholder="' + esc(placeholder) + '" data-label="' + esc(label) + '" data-kbd="' + (hint || 'text') + '">' +
            '</label>';
    }

    function SetupView() {
        this.el = document.createElement('div');
        this.el.className = 'setup-inst';
        this.tab = 'xtream';
        this.busy = false;
        this.opts = {};
        this.mounted = false;
        var self = this;
        this._onClick = function (e) { self.onClick(e); };
    }
    var SP = SetupView.prototype;

    SP.build = function () {
        this.el.innerHTML =
            '<div class="setup-wrap">' +
                '<div class="setup-glow"></div>' +
                '<div class="setup-head">' +
                    '<div class="setup-logo"><span class="setup-logo-mark">' + Icons.get('play') + '</span>' +
                        '<span class="setup-logo-name">Stream<strong>TV</strong></span></div>' +
                    '<div class="setup-tag">La tua TV, i tuoi contenuti</div>' +
                '</div>' +
                '<div class="setup-card">' +
                    '<div class="setup-card-head">' +
                        '<div class="setup-title">Accedi al tuo intrattenimento</div>' +
                        '<div class="setup-sub">Scegli come collegarti: server Xtream Codes oppure un link o una playlist M3U.</div>' +
                    '</div>' +
                    '<div class="setup-tabs">' +
                        '<button type="button" class="setup-tab focusable" data-tab="xtream">' + Icons.get('server') + '<span>Xtream Codes</span></button>' +
                        '<button type="button" class="setup-tab focusable" data-tab="m3u">' + Icons.get('link') + '<span>Playlist M3U</span></button>' +
                    '</div>' +
                    '<div class="setup-forms">' +
                        '<div class="setup-form" data-form="xtream">' +
                            '<div class="setup-row">' +
                                fieldHtml('su-name-x', 'Nome profilo (opzionale)', 'user', 'Es. Salotto, Casa al mare...', 'text') +
                                fieldHtml('su-host', 'Server / Host', 'globe', 'http://server.dominio.it:8080', 'url') +
                            '</div>' +
                            '<div class="setup-row">' +
                                fieldHtml('su-user', 'Username', 'user', 'Il tuo nome utente', 'text') +
                                fieldHtml('su-pass', 'Password', 'eye', 'La tua password', 'text') +
                            '</div>' +
                        '</div>' +
                        '<div class="setup-form hidden" data-form="m3u">' +
                            '<div class="setup-row">' +
                                fieldHtml('su-name-m', 'Nome profilo (opzionale)', 'user', 'Es. Playlist principale', 'text') +
                            '</div>' +
                            '<div class="setup-row">' +
                                fieldHtml('su-url', 'URL playlist M3U o link Xtream', 'link', 'http://server.dominio.it/get.php?username=...&type=m3u_plus&output=ts', 'url') +
                            '</div>' +
                            '<div class="setup-row">' +
                                '<span class="setup-m3u-note">' + Icons.get('info') + '<span>I link Xtream (get.php?username=...&amp;password=...) accedono in modalità Xtream completa. Le altre playlist M3U vengono scaricate e salvate sul dispositivo; Live, Film e Serie TV sono riconosciuti automaticamente.</span></span>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="setup-error hidden"></div>' +
                    '<div class="setup-actions">' +
                        '<button type="button" class="btn btn-primary btn-lg setup-submit focusable" data-act="submit">' +
                            Icons.get('play') + '<span class="setup-submit-lbl">Connetti</span></button>' +
                        '<span class="setup-hint">' + Icons.get('info') + '<span>Premi <b>OK</b> su un campo per aprire la <b>tastiera di sistema</b> della TV</span></span>' +
                    '</div>' +
                '</div>' +
                '<div class="setup-profiles hidden"></div>' +
            '</div>';

        this.el.addEventListener('click', this._onClick);
        this.forms = {
            xtream: this.el.querySelector('[data-form="xtream"]'),
            m3u: this.el.querySelector('[data-form="m3u"]')
        };
        this.tabs = {
            xtream: this.el.querySelector('.setup-tab[data-tab="xtream"]'),
            m3u: this.el.querySelector('.setup-tab[data-tab="m3u"]')
        };
        this.inputs = {};
        var all = this.el.querySelectorAll('.setup-input'), i, inp;
        for (i = 0; i < all.length; i++) {
            inp = all[i];
            this.inputs[inp.id] = inp;
            this.wireInput(inp);
        }
        this.errorEl = this.el.querySelector('.setup-error');
        this.submitBtn = this.el.querySelector('.setup-submit');
        this.submitLbl = this.el.querySelector('.setup-submit-lbl');
        this.profilesEl = this.el.querySelector('.setup-profiles');
    };

    SP.wireInput = function (inp) {
        var self = this;
        /* OK su un campo: apre (o riapre) la tastiera di sistema del TV */
        inp.__onEnter = function () { if (!self.busy) { self.openKbd(inp); } };
    };

    /* attiva il campo nativo: su Tizen TV il focus apre la tastiera di sistema (IME) */
    SP.openKbd = function (inp) {
        if (!inp || this.busy) { return; }
        try { if (document.activeElement === inp) { inp.blur(); } } catch (e) { /* ignore */ }
        Focus.set(inp, false);
    };

    SP.setTab = function (tab) {
        if (tab !== 'm3u') { tab = 'xtream'; }
        this.tab = tab;
        this.tabs.xtream.classList.toggle('is-active', tab === 'xtream');
        this.tabs.m3u.classList.toggle('is-active', tab === 'm3u');
        this.forms.xtream.classList.toggle('hidden', tab !== 'xtream');
        this.forms.m3u.classList.toggle('hidden', tab !== 'm3u');
        this.showError('');
    };

    SP.values = function () {
        return {
            nameX: U.trim(this.inputs['su-name-x'].value),
            host: U.trim(this.inputs['su-host'].value),
            username: U.trim(this.inputs['su-user'].value),
            password: this.inputs['su-pass'].value,
            nameM: U.trim(this.inputs['su-name-m'].value),
            url: U.trim(this.inputs['su-url'].value)
        };
    };

    SP.fill = function (p, tab) {
        p = p || {};
        this.inputs['su-name-x'].value = p.type === 'xtream' ? (p.name || '') : '';
        this.inputs['su-host'].value = p.type === 'xtream' ? (p.host || '') : '';
        this.inputs['su-user'].value = p.type === 'xtream' ? (p.username || '') : '';
        this.inputs['su-pass'].value = p.type === 'xtream' ? (p.password || '') : '';
        this.inputs['su-name-m'].value = p.type === 'm3u' ? (p.name || '') : '';
        this.inputs['su-url'].value = p.type === 'm3u' ? (p.url || '') : '';
        this.setTab(tab || (p.type === 'm3u' ? 'm3u' : 'xtream'));
    };

    SP.renderProfiles = function () {
        var list = Store.getProfiles(), box = this.profilesEl;
        if ((this.opts && this.opts.addMode) || !list.length) {
            box.classList.add('hidden');
            box.innerHTML = '';
            return;
        }
        box.classList.remove('hidden');
        var active = Store.getActiveProfile(), h = '<div class="setup-profiles-title">' + Icons.get('user') + '<span>Oppure riprendi un profilo salvato</span></div><div class="setup-profiles-list">', i, p;
        for (i = 0; i < list.length; i++) {
            p = list[i];
            var isM = p.type === 'm3u';
            h += '<button type="button" class="setup-profile focusable' + (active && active.id === p.id ? ' is-active' : '') + '" data-profile="' + esc(p.id) + '">' +
                '<span class="setup-profile-ico">' + Icons.get(isM ? 'link' : 'server') + '</span>' +
                '<span class="setup-profile-main"><span class="setup-profile-name">' + esc(p.name || (isM ? 'Playlist M3U' : p.username || 'Profilo')) + '</span>' +
                '<span class="setup-profile-sub">' + (isM ? 'Playlist M3U' : 'Xtream Codes · ' + esc(U.normalizeHost(p.host || ''))) + '</span></span>' +
                '<span class="setup-profile-go">' + Icons.get('chevRight') + '</span></button>';
        }
        h += '</div>';
        box.innerHTML = h;
    };

    SP.setBusy = function (busy, label) {
        this.busy = !!busy;
        this.submitBtn.classList.toggle('is-disabled', !!busy);
        if (this.submitLbl) { this.submitLbl.innerHTML = busy ? esc(label || 'Connessione...') : 'Connetti'; }
    };

    SP.showError = function (msg) {
        if (!this.errorEl) { return; }
        if (!msg) {
            this.errorEl.classList.add('hidden');
            this.errorEl.innerHTML = '';
            return;
        }
        this.errorEl.innerHTML = Icons.get('info') + '<span>' + esc(msg) + '</span>';
        this.errorEl.classList.remove('hidden');
    };

    SP.submit = function () {
        if (this.busy) { return; }
        var v = this.values(), profile, err = '', target = null;
        if (this.tab === 'xtream') {
            if (!v.host) { err = 'Inserisci l\'indirizzo del server (host).'; target = this.inputs['su-host']; }
            else if (!v.username) { err = 'Inserisci lo username.'; target = this.inputs['su-user']; }
            else if (!v.password) { err = 'Inserisci la password.'; target = this.inputs['su-pass']; }
            else {
                profile = {
                    type: 'xtream', name: v.nameX || v.username, host: U.normalizeHost(v.host),
                    username: v.username, password: v.password
                };
            }
        } else {
            if (!v.url) { err = 'Inserisci l\'URL della playlist M3U.'; target = this.inputs['su-url']; }
            else if (!/^https?:\/\/[^\s]+$/i.test(v.url)) { err = 'L\'URL della playlist non è valido: deve iniziare con http:// o https://'; target = this.inputs['su-url']; }
            else {
                var x = STV.Api.parseXtreamM3uLink(v.url);
                if (x) {
                    profile = {
                        type: 'xtream', name: v.nameM || x.username,
                        host: U.normalizeHost(x.host), username: x.username, password: x.password
                    };
                } else {
                    profile = { type: 'm3u', name: v.nameM || 'Playlist M3U', url: v.url };
                }
            }
        }
        if (err) {
            this.showError(err);
            if (target) { Focus.set(target, true); }
            return;
        }
        this.showError('');
        this.setBusy(true, 'Connessione...');
        STV.App.startSession(profile, { from: 'setup' });
    };

    SP.onClick = function (e) {
        var tabBtn = U.closest(e.target, '.setup-tab');
        if (tabBtn && this.el.contains(tabBtn)) {
            if (!this.busy) { this.setTab(tabBtn.getAttribute('data-tab')); }
            return;
        }
        var submit = U.closest(e.target, '[data-act="submit"]');
        if (submit && this.el.contains(submit)) { this.submit(); return; }
        var prof = U.closest(e.target, '.setup-profile');
        if (prof && this.el.contains(prof)) {
            if (this.busy) { return; }
            var p = Store.getProfile(prof.getAttribute('data-profile'));
            if (p) {
                this.showError('');
                STV.App.startSession(p, { from: 'setup' });
            }
        }
    };

    SP.defaultFocus = function () {
        var form = this.forms[this.tab] || this.forms.xtream;
        var first = form.querySelector('.setup-input');
        return first || null;
    };

    SP.onShow = function (opts) {
        opts = opts || {};
        this.opts = opts;
        if (!this.mounted) {
            this.build();
            this.mounted = true;
        }
        this.setBusy(false);
        var p = opts.prefill || {};
        this.fill(p, opts.tab || null);
        this.renderProfiles();
        this.showError(opts.error || '');
        if (Focus.current && this.el.contains(Focus.current)) { return; }
        var target = this.defaultFocus();
        if (target) { Focus.set(target, true); }
    };

    STV.Views = STV.Views || {};
    STV.Views.setup = function () { return new SetupView(); };

})(window, document);
