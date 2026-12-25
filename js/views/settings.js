/* Stream TV - views/settings.js : impostazioni (Player video, Controllo parentale, Versione) */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Store = STV.Store, UI = STV.UI;
    var esc = U.escapeHtml;

    var APP_VERSION = '1.0.1';

    var CARDS = [
        { id: 'player', icon: 'screenPlay', title: 'Player video', sub: 'AVPlay e formati video' },
        { id: 'parental', icon: 'shield', title: 'Controllo parentale', sub: 'Non attivo' },
        { id: 'version', icon: 'target', title: 'Versione', sub: 'STV IPTV ' + APP_VERSION }
    ];

    function SettingsView() {
        this.el = document.createElement('div');
        this.el.className = 'view settings-view view-hidden';
        this.activeNav = 'settings';
        this.built = false;
        this.started = false;
        this.listening = false;
        this.panel = null;
        var self = this;
        this._onClick = function (e) { self.onClick(e); };
        this._onParental = function () { if (self.started) { self.refreshParental(); } };
    }
    var SP = SettingsView.prototype;

    /* ================================================================== *
     *  COSTRUZIONE VISTA
     * ================================================================== */
    SP.build = function () {
        var h = '', i, c;
        for (i = 0; i < CARDS.length; i++) {
            c = CARDS[i];
            h += '<button type="button" class="set-card focusable" data-act="card" data-panel="' + c.id + '">' +
                '<span class="set-card-ico">' + Icons.get(c.icon) + '</span>' +
                '<span class="set-card-title">' + esc(c.title) + '</span>' +
                '<span class="set-card-sub"' + (c.id === 'parental' ? ' id="set-par-sub"' : '') + '>' + esc(c.sub) + '</span>' +
                '</button>';
        }
        this.el.innerHTML =
            '<div class="settings-wrap">' +
                '<div class="settings-grid">' + h + '</div>' +
                '<div class="set-panel-backdrop hidden" id="set-backdrop"></div>' +
                '<div class="set-panel hidden" id="set-panel" role="dialog" aria-modal="true"></div>' +
            '</div>';
        var self = this;
        this.el.addEventListener('click', this._onClick);
        this.els = {
            parSub: this.el.querySelector('#set-par-sub'),
            backdrop: this.el.querySelector('#set-backdrop'),
            panel: this.el.querySelector('#set-panel'),
            grid: this.el.querySelector('.settings-grid')
        };
        this.els.backdrop.addEventListener('click', function () { self.closePanel(); });
        this.built = true;
    };

    SP.q = function (sel) {
        return (this.els && this.els.panel) ? this.els.panel.querySelector(sel) : null;
    };

    SP.rowHtml = function (label, valueHtml) {
        return '<div class="set-row"><span class="set-lbl">' + esc(label) + '</span><span class="set-val">' + valueHtml + '</span></div>';
    };

    SP.panelHeadHtml = function (icon, kicker, title, extra) {
        return '<div class="set-panel-head">' +
            '<span class="set-panel-ico">' + Icons.get(icon) + '</span>' +
            '<div class="set-panel-headmain">' +
                '<div class="set-panel-kicker">' + esc(kicker) + '</div>' +
                '<div class="set-panel-title">' + esc(title) + '</div>' +
            '</div>' + (extra || '') +
            '</div>';
    };

    /* ================================================================== *
     *  PANNELLI
     * ================================================================== */
    SP.playerPanelHtml = function () {
        var Eng = STV.PlayerEngines || {};
        var avail = !!(Eng.av && Eng.av.available && Eng.av.available());
        var engine = avail ? 'AVPlay (Samsung Tizen)' : 'HTML5 Video (fallback browser)';
        var aspects = Eng.ASPECTS || [], labels = [], i;
        for (i = 0; i < aspects.length; i++) { labels.push(aspects[i].label); }
        return this.panelHeadHtml('screenPlay', 'Impostazioni', 'Player video') +
            '<div class="set-panel-body">' +
                '<p class="set-panel-lead">Stream TV riproduce i contenuti con il motore nativo AVPlay sui televisori Samsung Tizen e con il lettore HTML5 nel browser.</p>' +
                '<div class="set-rows">' +
                    this.rowHtml('Motore attivo', esc(engine)) +
                    this.rowHtml('Formato video', labels.length ? esc(labels.join(' · ')) : 'Auto · Adatta · Riempi · Estendi') +
                    this.rowHtml('Flussi supportati', 'Live TS/HLS · Film e Serie MP4/TS') +
                    this.rowHtml('Ripresa', 'Automatica per film ed episodi') +
                    this.rowHtml('Comandi in riproduzione', 'OK mostra i comandi · Indietro chiude il player') +
                '</div>' +
            '</div>' +
            '<div class="set-panel-actions">' +
                '<button type="button" class="btn focusable set-panel-close" data-act="panel-close">Chiudi</button>' +
            '</div>';
    };

    SP.parentalPanelHtml = function () {
        return this.panelHeadHtml('shield', 'Sicurezza', 'Controllo parentale', '<span class="set-pill" id="set-par-pill"></span>') +
            '<div class="set-panel-body">' +
                '<p class="set-panel-lead">Protegge l\'intrattenimento dei più piccoli: quando è attivo, canali, film, serie TV e risultati di ricerca appartenenti a categorie o titoli per adulti vengono nascosti in tutta l\'app.</p>' +
                '<div class="set-par-rows" id="set-par-rows"></div>' +
                '<div class="set-par-actions">' +
                    '<button type="button" class="btn focusable" data-act="parental-toggle" id="set-par-toggle"></button>' +
                    '<button type="button" class="btn focusable" data-act="parental-pin" id="set-par-pin">' + Icons.get('keyboard') + '<span>Cambia PIN</span></button>' +
                '</div>' +
                '<div class="set-note" id="set-par-note"></div>' +
            '</div>' +
            '<div class="set-panel-actions">' +
                '<button type="button" class="btn focusable set-panel-close" data-act="panel-close">Chiudi</button>' +
            '</div>';
    };

    SP.versionPanelHtml = function () {
        return this.panelHeadHtml('target', 'Informazioni', 'Versione') +
            '<div class="set-panel-body">' +
                '<div class="set-ver-hero">' +
                    '<div class="set-ver-name">Stream<b>TV</b></div>' +
                    '<div class="set-ver-num">' + APP_VERSION + '</div>' +
                '</div>' +
                '<div class="set-rows">' +
                    this.rowHtml('Applicazione', 'Stream TV · Lettore IPTV') +
                    this.rowHtml('Piattaforma', 'Samsung Tizen TV (2.3 e successivi)') +
                    this.rowHtml('Aggiornamenti', 'Installazione manuale (.wgt)') +
                    this.rowHtml('Dati salvati', 'Solo sul dispositivo') +
                '</div>' +
                '<div class="set-legal">' +
                    '<div class="set-legal-title">Info legali</div>' +
                    '<p class="set-info-lead">Stream TV è un semplice lettore IPTV.</p>' +
                    '<p>L\'applicazione non fornisce, non ospita e non distribuisce contenuti audiovisivi, canali, playlist, abbonamenti o servizi di streaming. Tutti i contenuti riprodotti provengono esclusivamente da server Xtream Codes o playlist M3U configurati in autonomia dall\'utente.</p>' +
                    '<p>Lo sviluppatore non esercita alcun controllo sulle fonti esterne e declina ogni responsabilità in merito alla disponibilità, alla legalità, ai diritti d\'autore e ai contenuti trasmessi. L\'utente è l\'unico responsabile dell\'utilizzo di fonti legittime e autorizzate, nel rispetto delle normative vigenti.</p>' +
                    '<p class="set-info-fine">I marchi e i loghi eventualmente citati appartengono ai rispettivi proprietari. I dati di profili, preferiti e cronologia restano salvati esclusivamente sul dispositivo.</p>' +
                '</div>' +
            '</div>' +
            '<div class="set-panel-actions">' +
                '<button type="button" class="btn focusable set-panel-close" data-act="panel-close">Chiudi</button>' +
            '</div>';
    };

    /* ================================================================== *
     *  APERTURA / CHIUSURA PANNELLO
     * ================================================================== */
    SP.openPanel = function (id) {
        if (!this.built) { return; }
        var html = '';
        if (id === 'player') { html = this.playerPanelHtml(); }
        else if (id === 'parental') { html = this.parentalPanelHtml(); }
        else if (id === 'version') { html = this.versionPanelHtml(); }
        else { return; }

        if (this.panel) { this.closePanel(true); }
        this.panel = id;
        this.els.panel.innerHTML = html;
        this.els.panel.className = 'set-panel set-panel-' + id;
        this.els.panel.scrollTop = 0;
        this.els.backdrop.classList.remove('hidden');

        var self = this;
        Focus.pushRoot(this.els.panel, function () { self.closePanel(); });

        if (id === 'parental') { this.refreshParental(); }

        var first = null;
        if (id === 'parental') { first = this.q('#set-par-toggle'); }
        if (!first) { first = this.q('.set-panel-close') || this.q('.focusable'); }
        if (first) { Focus.set(first, true); }
    };

    SP.closePanel = function () {
        if (!this.panel || !this.els) { return; }
        this.panel = null;
        this.els.panel.className = 'set-panel hidden';
        this.els.panel.innerHTML = '';
        this.els.backdrop.classList.add('hidden');
        if (Focus.rootEl() === this.els.panel) { Focus.popRoot(); }
    };

    /* usato dal Router quando si preme Indietro dalla topbar */
    SP.onBack = function () {
        if (this.panel) { this.closePanel(); return true; }
        return false;
    };

    /* ================================================================== *
     *  CONTROLLO PARENTALE
     * ================================================================== */
    SP.refreshParental = function () {
        if (!this.built) { return; }
        var p = Store.getParental(), on = p.enabled;
        if (this.els.parSub) {
            this.els.parSub.innerHTML = esc(on ? 'Attivo · PIN impostato' : 'Non attivo');
        }
        if (this.panel !== 'parental') { return; }
        var pill = this.q('#set-par-pill'), rows = this.q('#set-par-rows'), toggle = this.q('#set-par-toggle'),
            pin = this.q('#set-par-pin'), note = this.q('#set-par-note');
        if (!toggle) { return; }
        if (pill) {
            pill.className = 'set-pill ' + (on ? 'set-pill-on' : 'set-pill-off');
            pill.innerHTML = on ? 'Attivo' : 'Non attivo';
        }
        if (rows) {
            rows.innerHTML =
                this.rowHtml('Stato', on ? '<span class="set-badge on">' + Icons.get('check') + '<span>Protezione attiva</span></span>'
                    : '<span class="set-badge off">' + Icons.get('eye') + '<span>Protezione non attiva</span></span>') +
                this.rowHtml('Codice PIN', on ? 'Configurato · 4 cifre' : 'Non configurato') +
                this.rowHtml('Filtro', 'Categorie e titoli per adulti');
        }
        var tFoc = toggle.classList.contains('focused');
        toggle.innerHTML = Icons.get(on ? 'close' : 'check') + '<span>' + (on ? 'Disattiva filtro' : 'Attiva filtro') + '</span>';
        toggle.className = 'btn focusable' + (on ? '' : ' btn-primary') + (tFoc ? ' focused' : '');
        if (pin) {
            var pFoc = pin.classList.contains('focused');
            pin.className = 'btn focusable' + (on ? '' : ' hidden') + (pFoc ? ' focused' : '');
        }
        if (note) {
            note.innerHTML = Icons.get('info') + '<span>' + (on
                ? 'Per disattivare il filtro o modificare il PIN verrà richiesto il codice attuale.'
                : 'Per attivare il filtro scegli un PIN di 4 cifre. Conservalo: servirà per disattivarlo.') + '</span>';
        }
    };

    SP.focusToggle = function () {
        if (!this.started || this.panel !== 'parental') { return; }
        var t = this.q('#set-par-toggle');
        if (t) { Focus.set(t, true); }
    };

    /* ---------------- PIN CON TASTIERA DI SISTEMA ---------------- */
    SP._focusPin = function () {
        var inp = this._pinInput;
        if (!inp || !document.body.contains(inp)) { return; }
        try { if (document.activeElement === inp) { inp.blur(); } } catch (e) { /* ignore */ }
        Focus.set(inp, false);
    };

    SP.askPin = function (title, desc, okLabel, cb) {
        var self = this, boxRef = null;

        function confirmPin() {
            if (!boxRef) { return; }
            var inp = boxRef.querySelector('#set-pin-input');
            var err = boxRef.querySelector('#set-pin-err');
            var v = inp ? U.trim(inp.value) : '';
            if (!/^\d{4}$/.test(v)) {
                if (err) {
                    err.innerHTML = Icons.get('info') + '<span>Il PIN deve contenere esattamente 4 cifre.</span>';
                    err.classList.remove('hidden');
                }
                if (inp) { inp.value = ''; }
                self._focusPin();
                return;
            }
            UI.close();
            cb(v);
        }

        UI.open({
            title: title,
            className: 'modal-pin',
            html: '<div class="pin-box">' +
                    '<div class="pin-desc">' + esc(desc) + '</div>' +
                    '<label class="pin-field" for="set-pin-input">' +
                        '<span class="pin-field-lbl">' + Icons.get('shield') + '<span>PIN di 4 cifre</span></span>' +
                        '<input id="set-pin-input" class="pin-input focusable" type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="••••" aria-label="PIN di 4 cifre">' +
                    '</label>' +
                    '<div class="pin-hint">' + Icons.get('keyboard') + '<span>Premi <b>OK</b> sul campo per aprire la <b>tastiera di sistema</b> Samsung, digita il PIN e conferma.</span></div>' +
                    '<div class="pin-err hidden" id="set-pin-err"></div>' +
                '</div>',
            buttons: [
                { label: 'Annulla', onClick: function () { UI.close(); } },
                { label: okLabel || 'Conferma', primary: true, onClick: function () { confirmPin(); } }
            ],
            focusSelector: '#set-pin-input',
            onMount: function (box) {
                boxRef = box;
                var inp = box.querySelector('#set-pin-input');
                var err = box.querySelector('#set-pin-err');
                self._pinInput = inp;
                inp.__onEnter = function () { confirmPin(); };
                inp.addEventListener('input', function () {
                    var clean = inp.value.replace(/\D+/g, '').substring(0, 4);
                    if (clean !== inp.value) { inp.value = clean; }
                    if (err && !err.classList.contains('hidden')) {
                        err.classList.add('hidden');
                        err.innerHTML = '';
                    }
                });
                /* porta subito il focus nativo sul campo: su Tizen TV si apre la tastiera di sistema */
                self._focusPin();
            },
            onClose: function () {
                self._pinInput = null;
            }
        });
    };

    SP.toggleParental = function () {
        var self = this, p = Store.getParental();
        if (!p.enabled) {
            this.askPin('Attiva Parental Control', 'Scegli un PIN di 4 cifre', 'Attiva', function (pin) {
                Store.setParental({ enabled: true, pin: pin });
                UI.toast('Parental Control attivato');
                self.refreshParental();
                self.focusToggle();
            });
        } else {
            this.askPin('Disattiva Parental Control', 'Inserisci il PIN attuale', 'Disattiva', function (pin) {
                if (!Store.verifyParentalPin(pin)) {
                    UI.toast('PIN errato: Parental Control ancora attivo');
                    self.focusToggle();
                    return;
                }
                Store.setParental({ enabled: false, pin: p.pin });
                UI.toast('Parental Control disattivato');
                self.refreshParental();
                self.focusToggle();
            });
        }
    };

    SP.changePin = function () {
        var self = this, p = Store.getParental();
        if (!p.enabled) { UI.toast('Attiva prima il Parental Control'); return; }
        this.askPin('PIN attuale', 'Inserisci il PIN attuale', 'Continua', function (cur) {
            if (!Store.verifyParentalPin(cur)) {
                UI.toast('PIN attuale errato');
                self.focusToggle();
                return;
            }
            self.askPin('Nuovo PIN', 'Scegli il nuovo PIN di 4 cifre', 'Salva', function (np) {
                Store.setParental({ enabled: true, pin: np });
                UI.toast('PIN aggiornato');
                self.refreshParental();
                self.focusToggle();
            });
        });
    };

    /* ================================================================== *
     *  EVENTI / CICLO DI VITA
     * ================================================================== */
    SP.onClick = function (e) {
        var t = U.closest(e.target, '[data-act]');
        if (!t || !this.el.contains(t)) { return; }
        var act = t.getAttribute('data-act');
        if (act === 'card') { this.openPanel(t.getAttribute('data-panel')); }
        else if (act === 'panel-close') { this.closePanel(); }
        else if (act === 'parental-toggle') { this.toggleParental(); }
        else if (act === 'parental-pin') { this.changePin(); }
    };

    SP.defaultFocus = function () {
        return this.els && this.els.grid ? this.els.grid.querySelector('.set-card') : null;
    };

    SP.onShow = function () {
        if (!this.built) { this.build(); }
        if (!this.listening) {
            this.listening = true;
            STV.Events.on('parental:changed', this._onParental);
        }
        this.started = true;
        this.refreshParental();
    };

    SP.onHide = function () {
        this.started = false;
        if (this.panel) { this.closePanel(); }
    };

    SP.onDestroy = function () {
        this.started = false;
        if (this.panel) { this.closePanel(); }
        if (this.listening) {
            this.listening = false;
            STV.Events.off('parental:changed', this._onParental);
        }
    };

    STV.Views = STV.Views || {};
    STV.Views.settings = function () { return new SettingsView(); };

})(window, document);
