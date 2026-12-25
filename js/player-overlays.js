/* Stream TV - player-overlays.js : pannelli del player (canali, EPG, aiuto, errore, fine episodio) */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var P = STV.Player;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Data = STV.Data, UI = STV.UI;
    var esc = U.escapeHtml;

    /* ================================================================== *
     *  OVERLAY GENERICO
     * ================================================================== */
    P.openOverlay = function (kind, html, opts) {
        opts = opts || {};
        P.hideOsd();
        P.hideFeedback();
        var el = P.overlayEl;
        el.className = 'pl-overlay ' + (opts.cls || '');
        el.innerHTML = html;
        P.overlay = { kind: kind, el: el, opts: opts, prevAfter: Focus.afterFocus, onAct: opts.onAct || null };
        Focus.afterFocus = function (f) {
            if (opts.onFocus) { try { opts.onFocus(f); } catch (e) { if (window.console) { console.error(e); } } }
        };
        Focus.pushRoot(el, function () {
            if (opts.onPop) { opts.onPop(); } else { P.closeOverlay(); }
        });
        if (opts.onOpen) {
            try { opts.onOpen(el); } catch (err) { if (window.console) { console.error(err); } }
        }
        if (opts.focus) {
            var t = el.querySelector(opts.focus);
            if (t) { Focus.set(t, true); }
        } else if (!opts.noAutoFocus) {
            Focus.focusFirst();
        }
    };

    P.closeOverlay = function (silent) {
        if (!P.overlay) { return; }
        var ov = P.overlay;
        P.overlay = null;
        if (P.endTimer) { clearInterval(P.endTimer); P.endTimer = null; }
        if (P.nextCountdown) { P.nextCountdown = 0; }
        Focus.afterFocus = ov.prevAfter || null;
        /* Nasconde e svuota il pannello PRIMA di spostare il focus: cosi'
           focusFirst() non puo' riagganciare un pulsante dell'overlay appena
           chiuso (che verrebbe poi rimosso dal DOM). */
        ov.el.className = 'pl-overlay hidden';
        ov.el.innerHTML = '';
        if (silent) {
            var roots = Focus.roots;
            if (roots.length > 1 && roots[roots.length - 1].el === ov.el) { roots.pop(); }
        } else {
            Focus.popRoot();
        }
        if (ov.opts && ov.opts.onClose) {
            try { ov.opts.onClose(); } catch (e) { if (window.console) { console.error(e); } }
        }
    };

    /* ================================================================== *
     *  LISTA CANALI (Live) - rendering incrementale
     * ================================================================== */
    P.openChannelList = function () {
        if (!P.active || !P.opts || P.opts.mode !== 'live' || !P.opts.live) { return; }
        var live = P.opts.live, list = live.list, curIdx = live.index, total = list.length;
        if (!total) { return; }
        var st = { start: 0, end: 0 };
        var html = '<div class="pl-ch-panel">' +
            '<div class="pl-overlay-head"><div class="pl-ov-title">' + Icons.get('list') + '<span>Lista canali</span></div>' +
            '<div class="pl-ov-sub">' + esc(live.categoryName || 'Canali') + ' · ' + (curIdx + 1) + ' / ' + total + '</div></div>' +
            '<div class="pl-ch-list scroll-y" id="pl-ch-list"></div>' +
            '<div class="pl-ov-hint">OK Guarda · ▲▼ Scorri · Indietro Chiudi</div></div>';

        P.openOverlay('channels', html, {
            cls: 'pl-overlay-right',
            noAutoFocus: true,
            onPop: function () { P.closeOverlay(); },
            onAct: function (act, el) {
                if (act !== 'ch') { return; }
                var idx = parseInt(el.getAttribute('data-idx'), 10);
                if (isNaN(idx)) { return; }
                if (idx === P.opts.live.index) { P.closeOverlay(); return; }
                P.tuneIndex(idx);
            },
            onOpen: function (el) {
                var listEl = el.querySelector('#pl-ch-list');
                var chunk = 40;
                st.start = Math.max(0, curIdx - 8);
                st.end = Math.min(total, st.start + chunk);
                if (st.end - st.start < chunk) { st.start = Math.max(0, st.end - chunk); }

                function rowHtml(i) {
                    var ch = list[i];
                    return '<div class="pl-ch-row focusable' + (i === curIdx ? ' is-current' : '') + '" data-act="ch" data-idx="' + i + '">' +
                        '<span class="pl-ch-num">' + (i + 1) + '</span><span class="pl-ch-name">' + esc(ch.name) + '</span>' +
                        (i === curIdx ? '<span class="pl-ch-on">IN ONDA</span>' : '') + '</div>';
                }
                function render() {
                    var h = '', i;
                    for (i = st.start; i < st.end; i++) { h += rowHtml(i); }
                    listEl.innerHTML = h;
                }
                function append() {
                    if (st.end >= total) { return; }
                    var h = '', newEnd = Math.min(total, st.end + chunk), i;
                    for (i = st.end; i < newEnd; i++) { h += rowHtml(i); }
                    listEl.insertAdjacentHTML('beforeend', h);
                    st.end = newEnd;
                }
                function prepend() {
                    if (st.start <= 0) { return; }
                    var before = listEl.scrollHeight;
                    var newStart = Math.max(0, st.start - chunk), h = '', i;
                    for (i = newStart; i < st.start; i++) { h += rowHtml(i); }
                    listEl.insertAdjacentHTML('afterbegin', h);
                    st.start = newStart;
                    listEl.scrollTop += (listEl.scrollHeight - before);
                }
                P._chState = { st: st, append: append, prepend: prepend };
                render();
                listEl.addEventListener('scroll', function () {
                    if (listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 320) { append(); }
                    else if (listEl.scrollTop < 220) { prepend(); }
                });
                var active = listEl.querySelector('.is-current') || listEl.querySelector('.pl-ch-row');
                if (active) { Focus.set(active, true); } else { Focus.focusFirst(); }
            },
            onFocus: function (f) {
                var chs = P._chState;
                if (!chs) { return; }
                var row = U.closest(f, '.pl-ch-row');
                if (!row) { return; }
                var idx = parseInt(row.getAttribute('data-idx'), 10);
                if (isNaN(idx)) { return; }
                if (idx >= chs.st.end - 5) { chs.append(); }
                if (idx <= chs.st.start + 3) { chs.prepend(); }
            }
        });
    };

    /* ================================================================== *
     *  GUIDA TV / EPG (Live)
     * ================================================================== */
    P.openEpgOverlay = function () {
        if (!P.active || !P.opts || P.opts.mode !== 'live') { return; }
        var id = P.opts.epgId, name = P.opts.title;
        var html = '<div class="pl-epg-panel">' +
            '<div class="pl-overlay-head"><div class="pl-ov-title">' + Icons.get('guide') + '<span>Guida TV</span></div>' +
            '<div class="pl-ov-sub">' + esc(name) + '</div></div>' +
            '<div class="pl-epg-body scroll-y" id="pl-epg-body">' + UI.spinner('Caricamento guida...') + '</div>' +
            '<div class="pl-ov-hint">OK Guarda il canale · ▲▼ Scorri · Indietro Chiudi</div></div>';

        P.openOverlay('epg', html, {
            cls: 'pl-overlay-center pl-overlay-epg',
            noAutoFocus: true,
            onPop: function () { P.closeOverlay(); },
            onAct: function (act) { if (act === 'tune') { P.closeOverlay(); } },
            onOpen: function (el) {
                var body = el.querySelector('#pl-epg-body');
                function renderList(list) {
                    if (!P.overlay || P.overlay.kind !== 'epg') { return; }
                    var h = '', i, p, isCur, st, en, pct, now = Date.now();
                    var nn = Data.nowNext(list), cur = nn.now;
                    for (i = 0; i < list.length; i++) {
                        p = list[i];
                        isCur = !!(cur && p === cur);
                        st = p.startTs ? U.formatClock(new Date(p.startTs)) : '';
                        en = p.endTs ? U.formatClock(new Date(p.endTs)) : '';
                        pct = (isCur && p.endTs > p.startTs) ? Math.round(U.clamp((now - p.startTs) / (p.endTs - p.startTs), 0, 1) * 100) : 0;
                        h += '<div class="pl-epg-row focusable' + (isCur ? ' is-current' : '') + '" data-act="tune">' +
                            '<div class="pl-epg-row-time"><span>' + esc(st) + '</span><span>' + esc(en) + '</span></div>' +
                            '<div class="pl-epg-row-main"><div class="pl-epg-row-title">' + esc(p.title) +
                            (isCur ? '<span class="pl-epg-on">IN ONDA</span>' : '') + '</div>' +
                            (p.desc ? '<div class="pl-epg-row-desc">' + esc(p.desc) + '</div>' : '') +
                            (isCur ? '<div class="pl-epg-row-bar"><div style="width:' + pct + '%"></div></div>' : '') +
                            '</div></div>';
                    }
                    body.innerHTML = h;
                    var curEl = body.querySelector('.is-current') || body.querySelector('.pl-epg-row');
                    if (curEl) { Focus.set(curEl, true); } else { Focus.focusFirst(); }
                }
                if (!id) {
                    body.innerHTML = UI.empty('guide', 'Guida TV non disponibile', 'Il canale non dispone di un ID EPG.');
                    return;
                }
                Data.getEpgFull(id, function (err, list) {
                    if (!P.overlay || P.overlay.kind !== 'epg') { return; }
                    if (!err && list && list.length) { renderList(list); return; }
                    if (P.epg && P.epg.length) { renderList(P.epg); return; }
                    body.innerHTML = UI.empty('guide', 'Guida TV non disponibile',
                        err ? 'Impossibile caricare i dati EPG.' : 'Il server non fornisce dati EPG per questo canale.');
                });
            }
        });
    };

    /* ================================================================== *
     *  AIUTO / COMANDI
     * ================================================================== */
    P.openHelp = function () {
        if (!P.active) { return; }
        var rows = [
            ['OK', 'Mostra o nasconde i comandi'],
            ['◀ ▶', 'Film/Serie: −60s / +60s — Live: canale precedente / successivo'],
            ['▲ ▼', 'Film/Serie: −60s / +60s — Live: Guida TV / Lista canali'],
            ['CH+ / CH-', 'Live: canale successivo / precedente — Film: film successivo / precedente — Episodi: episodio successivo / precedente'],
            ['Play/Pausa', 'Avvia o sospendi la riproduzione'],
            ['◀◀ ▶▶', 'Film/Serie: −60s / +60s — Live: zapping'],
            ['Stop', 'Chiude il player'],
            ['Rosso', 'Cambia traccia audio'],
            ['Verde', 'Attiva o disattiva i sottotitoli'],
            ['Giallo', 'Cambia formato video (Auto, Adatta, Riempi, Estendi)'],
            ['Blu', 'Apre la lista canali (solo Live)'],
            ['Info / Guida', 'Guida TV EPG (Live) — questo pannello (Film/Serie)'],
            ['Volume', 'Gestito direttamente dalla TV Samsung (OSD di sistema)'],
            ['Indietro', 'Nasconde i comandi, chiude i pannelli o esce dal player']
        ];
        var h = '<div class="pl-help-panel">' +
            '<div class="pl-overlay-head"><div class="pl-ov-title">' + Icons.get('help') + '<span>Comandi del telecomando</span></div></div>' +
            '<div class="pl-help-grid">', i;
        for (i = 0; i < rows.length; i++) {
            h += '<div class="pl-help-row"><span class="pl-help-key">' + esc(rows[i][0]) + '</span><span class="pl-help-txt">' + esc(rows[i][1]) + '</span></div>';
        }
        h += '</div><div class="pl-help-actions"><button type="button" class="btn btn-primary focusable" data-act="closehelp">' + Icons.get('check') + '<span>Chiudi</span></button></div></div>';
        P.openOverlay('help', h, {
            cls: 'pl-overlay-center pl-overlay-help',
            focus: '[data-act="closehelp"]',
            onPop: function () { P.closeOverlay(); },
            onAct: function (act) { if (act === 'closehelp') { P.closeOverlay(); } }
        });
    };

    /* ================================================================== *
     *  ERRORE DI RIPRODUZIONE
     * ================================================================== */
    P.showErrorOverlay = function () {
        if (!P.active || !P.opts) { return; }
        if (P.overlay && P.overlay.kind === 'error') { return; }
        P.errorActive = true;
        P.hideLoading();
        P.clearTimers();
        var h = '<div class="pl-end-box pl-err-box">' +
            '<div class="pl-end-ico err">' + Icons.get('info') + '</div>' +
            '<div class="pl-end-title">Riproduzione non riuscita</div>' +
            '<div class="pl-end-sub">' + esc(P.opts.title || '') + '</div>' +
            '<div class="pl-err-msg">Il contenuto non è disponibile o la connessione al server è assente.</div>' +
            '<div class="pl-end-actions">' +
                '<button type="button" class="btn btn-primary focusable" data-act="retry" data-nav-up="[data-act=closepl]" data-nav-down="[data-act=closepl]">' + Icons.get('refresh') + '<span>Riprova</span></button>' +
                '<button type="button" class="btn focusable" data-act="closepl" data-nav-up="[data-act=retry]" data-nav-down="[data-act=retry]">' + Icons.get('close') + '<span>Chiudi</span></button>' +
            '</div></div>';
        P.openOverlay('error', h, {
            cls: 'pl-overlay-center pl-overlay-dark',
            onPop: function () { P.exit(); },
            onAct: function (act) {
                if (act === 'retry') { P.closeOverlay(); P.retry(); }
                else { P.exit(); }
            }
        });
    };

    /* ================================================================== *
     *  FINE RIPRODUZIONE / PROSSIMO EPISODIO
     * ================================================================== */
    P.showEndOverlay = function () {
        if (!P.active || !P.opts) { return; }
        var next = P.opts.next;
        var sub = (P.opts.title || '') + (P.opts.subtitle ? ' · ' + P.opts.subtitle : '');
        var h = '<div class="pl-end-box">' +
            '<div class="pl-end-ico">' + Icons.get('check') + '</div>' +
            '<div class="pl-end-title">Riproduzione terminata</div>' +
            '<div class="pl-end-sub">' + esc(sub) + '</div>' +
            '<div class="pl-end-actions">' +
                (next ? '<button type="button" class="btn btn-primary focusable" data-act="next">' + Icons.get('next') + '<span id="pl-next-lbl">Prossimo episodio (10)</span></button>' : '') +
                '<button type="button" class="btn' + (next ? '' : ' btn-primary') + ' focusable" data-act="replay">' + Icons.get('replay') + '<span>Rivedi</span></button>' +
                '<button type="button" class="btn focusable" data-act="closepl">' + Icons.get('close') + '<span>Chiudi</span></button>' +
            '</div>' +
            '<div class="pl-end-hint">' + (next ? 'Avvio automatico del prossimo episodio tra pochi secondi' : 'Premi OK per scegliere') + ' · Indietro per uscire</div>' +
            '</div>';
        P.openOverlay('end', h, {
            cls: 'pl-overlay-center pl-overlay-dark',
            focus: next ? '[data-act="next"]' : '[data-act="replay"]',
            onPop: function () { P.exit(); },
            onAct: function (act) {
                if (act === 'next') { P.gotoNext(); }
                else if (act === 'replay') { P.doReplay(); }
                else { P.exit(); }
            }
        });
        if (next) {
            P.nextCountdown = 10;
            if (P.endTimer) { clearInterval(P.endTimer); }
            P.endTimer = setInterval(function () {
                P.nextCountdown--;
                if (P.nextCountdown <= 0) {
                    clearInterval(P.endTimer);
                    P.endTimer = null;
                    P.gotoNext();
                    return;
                }
                var lbl = document.getElementById('pl-next-lbl');
                if (lbl) { lbl.innerHTML = 'Prossimo episodio (' + P.nextCountdown + ')'; }
            }, 1000);
        }
    };

    P.gotoNext = function () {
        if (!P.active || !P.opts) { return; }
        var nx = P.opts.next, series = P.opts.series;
        if (P.endTimer) { clearInterval(P.endTimer); P.endTimer = null; }
        if (!nx || !series) { P.closeOverlay(); return; }
        P.playEpisode(series, nx.ep, 0);
    };

    P.doReplay = function () {
        if (!P.active || !P.opts) { return; }
        var o = P.opts, copy = {}, k;
        for (k in o) { if (o.hasOwnProperty(k)) { copy[k] = o[k]; } }
        copy.startPosMs = 0;
        if (P.endTimer) { clearInterval(P.endTimer); P.endTimer = null; }
        P.startSession(copy);
    };

})(window, document);
