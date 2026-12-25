/* Stream TV - player-osd.js : interfaccia OSD, tasti telecomando, tracce, formato, zapping */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var P = STV.Player;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, KEY = STV.KEY, Data = STV.Data;
    var ASPECTS = STV.PlayerEngines.ASPECTS;
    var esc = U.escapeHtml;

    var SEEK_MS = 60000;

    /* Un tasto di salto/zapping tenuto premuto non deve ripetere l'azione:
       su Tizen vecchio e.repeat puo' mancare, quindi si segue il keydown
       fino al keyup (con scadenza di sicurezza se il keyup si perde). */
    function actionHeld(code, e) {
        var now = Date.now();
        if (!P._heldKeys) { P._heldKeys = {}; }
        var h = P._heldKeys;
        if (e && e.repeat) { h[code] = now; return true; }
        if (h[code] && now - h[code] < 700) { h[code] = now; return true; }
        h[code] = now;
        return false;
    }

    function shortLang(info, n) {
        var s = U.trim(String(info || ''));
        if (!s) { return 'T' + (n || 1); }
        s = s.split(',')[0].replace(/\(.*\)/g, '').replace(/[0-9.]+ch/ig, '').replace(/^\s+|\s+$/g, '');
        var l = s.toLowerCase();
        var map = {
            'italian': 'ITA', 'italiano': 'ITA', 'ita': 'ITA', 'it': 'IT',
            'english': 'ENG', 'inglese': 'ENG', 'eng': 'ENG', 'en': 'EN',
            'spanish': 'SPA', 'español': 'SPA', 'espanol': 'SPA', 'spa': 'SPA', 'es': 'ES',
            'french': 'FRA', 'francese': 'FRA', 'fra': 'FRA', 'fr': 'FR',
            'german': 'GER', 'tedesco': 'GER', 'ger': 'GER', 'deu': 'GER', 'de': 'DE',
            'und': '—', 'undefined': '—', 'unknown': '—'
        };
        if (map[l]) { return map[l]; }
        if (l.length <= 3) { return l.toUpperCase(); }
        return s.substr(0, 6).toUpperCase();
    }

    /* ================================================================== *
     *  COSTRUZIONE UI
     * ================================================================== */
    P.buildUi = function () {
        var ui = P.ui;
        ui.innerHTML =
            '<div id="pl-busy" class="pl-busy hidden"><div class="spinner"></div><div class="pl-busy-text" id="pl-busy-text">Caricamento...</div></div>' +
            '<div id="pl-top" class="pl-top hidden">' +
                '<div class="pl-top-left"><div class="pl-title" id="pl-title"></div><div class="pl-sub" id="pl-sub"></div></div>' +
                '<div class="pl-top-right"><span class="pl-live hidden" id="pl-live"><i></i>LIVE</span><span class="pl-clock" id="pl-clock"></span></div>' +
            '</div>' +
            '<div id="pl-feedback" class="pl-feedback hidden"></div>' +
            '<div id="pl-osd" class="pl-osd hidden">' +
                '<div class="pl-buttons" id="pl-buttons"></div>' +
                '<div class="pl-epg-strip hidden" id="pl-epg-strip"></div>' +
                '<div class="pl-progress hidden" id="pl-progress">' +
                    '<span class="pl-time" id="pl-cur">0:00</span>' +
                    '<div class="pl-bar"><div class="pl-bar-bg"><div class="pl-bar-fill" id="pl-fill"></div></div><div class="pl-bar-knob" id="pl-knob"></div></div>' +
                    '<span class="pl-time" id="pl-dur">0:00</span>' +
                '</div>' +
            '</div>';
        var $ = function (id) { return document.getElementById(id); };
        P.els = {
            busy: $('pl-busy'), busyText: $('pl-busy-text'), top: $('pl-top'), title: $('pl-title'), sub: $('pl-sub'),
            live: $('pl-live'), clock: $('pl-clock'), feedback: $('pl-feedback'), osd: $('pl-osd'),
            epgStrip: $('pl-epg-strip'), progress: $('pl-progress'), cur: $('pl-cur'), dur: $('pl-dur'),
            fill: $('pl-fill'), knob: $('pl-knob'), buttons: $('pl-buttons')
        };
        P.rebuildButtons();
        P.updateOsdStatic();
    };

    P.buttonDefs = function () {
        var o = P.opts || {}, live = o.mode === 'live';
        var len = live && o.live && o.live.list ? o.live.list.length : 0;
        var defs = [];
        if (live) {
            if (len > 1) { defs.push({ act: 'prev', icon: 'prev', label: 'Precedente' }); }
        } else {
            defs.push({ act: 'rew', icon: 'replay60', label: '−60s' });
        }
        defs.push({ act: 'playpause', icon: 'pause', label: 'Pausa', primary: true });
        if (live) {
            if (len > 1) { defs.push({ act: 'next', icon: 'next', label: 'Successivo' }); }
        } else {
            defs.push({ act: 'ffw', icon: 'forward60', label: '+60s' });
        }
        defs.push({ act: 'aspect', icon: 'aspect', label: 'Formato', sub: ASPECTS[P.aspectIdx || 0].label });
        defs.push({ act: 'close', icon: 'close', label: live ? 'Esci' : 'Chiudi', sub: '' });
        return defs;
    };

    P.rebuildButtons = function () {
        if (!P.els) { return; }
        var defs = P.buttonDefs(), html = '', i, d;
        for (i = 0; i < defs.length; i++) {
            d = defs[i];
            html += '<button type="button" class="pl-btn focusable' + (d.primary ? ' pl-btn-main' : '') + '" data-act="' + d.act + '">' +
                '<span class="pl-btn-ico">' + Icons.get(d.icon) + '</span>' +
                '<span class="pl-btn-lbl">' + esc(d.label) + '</span>' +
                '<span class="pl-btn-sub">' + esc(d.sub || '\u00a0') + '</span></button>';
        }
        P.els.buttons.innerHTML = html;
        P.els.buttons.classList.toggle('pl-buttons-icononly', !!(P.opts && P.opts.mode === 'live'));
        P.btnIco = {}; P.btnLbl = {}; P.btnSub = {};
        var btns = P.els.buttons.querySelectorAll('.pl-btn');
        for (i = 0; i < btns.length; i++) {
            var act = btns[i].getAttribute('data-act');
            P.btnIco[act] = btns[i].querySelector('.pl-btn-ico');
            P.btnLbl[act] = btns[i].querySelector('.pl-btn-lbl');
            P.btnSub[act] = btns[i].querySelector('.pl-btn-sub');
        }
        P.updateButtonLabels();
    };

    P.updateButtonLabels = function () {
        if (!P.els || !P.btnSub || !P.opts) { return; }
        if (P.btnSub.audio) { P.btnSub.audio.innerHTML = esc(P.audioSubLabel()); }
        if (P.btnSub.subs) { P.btnSub.subs.innerHTML = esc(P.subSubLabel()); }
        if (P.btnSub.aspect) { P.btnSub.aspect.innerHTML = esc(ASPECTS[P.aspectIdx || 0].label); }
        if (P.btnIco.playpause) {
            P.btnIco.playpause.innerHTML = Icons.get(P.paused ? 'play' : 'pause');
            P.btnLbl.playpause.innerHTML = P.paused ? 'Riprendi' : 'Pausa';
        }
        if (P.btnSub.channels && P.opts.live) {
            P.btnSub.channels.innerHTML = (P.opts.live.index + 1) + '/' + P.opts.live.list.length;
        }
    };

    P.audioSubLabel = function () {
        if (P.curAudio < 0) { return '—'; }
        var list = P.tracks.audio, i;
        for (i = 0; i < list.length; i++) { if (list[i].index === P.curAudio) { return shortLang(list[i].info, i + 1); } }
        return '—';
    };

    P.subSubLabel = function () {
        if (P.curText < 0) { return 'Off'; }
        var list = P.tracks.text, i;
        for (i = 0; i < list.length; i++) { if (list[i].index === P.curText) { return shortLang(list[i].info, i + 1); } }
        return 'On';
    };

    P.updateOsdStatic = function () {
        if (!P.els || !P.opts) { return; }
        var o = P.opts;
        P.els.title.innerHTML = esc(o.title || '');
        var sub = o.subtitle || '';
        if (o.mode === 'live' && o.live && o.live.list) {
            sub = (o.live.categoryName ? o.live.categoryName + ' · ' : '') + 'Canale ' + (o.live.index + 1) + ' di ' + o.live.list.length;
        }
        P.els.sub.innerHTML = esc(sub);
        if (o.mode === 'live') {
            P.els.live.classList.remove('hidden');
            P.els.progress.classList.add('hidden');
            P.els.epgStrip.classList.remove('hidden');
        } else {
            P.els.live.classList.add('hidden');
            P.els.progress.classList.remove('hidden');
            P.els.epgStrip.classList.add('hidden');
        }
        P.els.clock.innerHTML = U.formatClock();
    };

    P.parseTracks = function (list) {
        var out = { audio: [], text: [], video: [] }, i, t, type, idx, info;
        for (i = 0; i < (list || []).length; i++) {
            t = list[i];
            if (!t) { continue; }
            type = String(t.type || '').toUpperCase();
            idx = parseInt(t.index, 10);
            if (isNaN(idx)) { idx = t.index; }
            info = U.trim(String(t.extra_info || t.extraInfo || ''));
            if (type === 'AUDIO') { out.audio.push({ index: idx, info: info }); }
            else if (type === 'TEXT' || type === 'SUBTITLE' || type === 'SUBTITLES') { out.text.push({ index: idx, info: info }); }
            else if (type === 'VIDEO') { out.video.push({ index: idx, info: info }); }
        }
        return out;
    };

    /* ================================================================== *
     *  LOADING / FEEDBACK / OSD
     * ================================================================== */
    P.showLoading = function (text) {
        if (!P.els) { return; }
        P.els.busyText.innerHTML = esc(text || 'Caricamento...');
        P.els.busy.classList.remove('hidden');
    };
    P.hideLoading = function () { if (P.els) { P.els.busy.classList.add('hidden'); } };

    P.flashFeedback = function (text) {
        if (!P.els) { return; }
        P.els.feedback.innerHTML = esc(text);
        P.els.feedback.classList.remove('hidden');
        if (P.feedbackTimer) { clearTimeout(P.feedbackTimer); }
        P.feedbackTimer = setTimeout(function () {
            P.feedbackTimer = null;
            if (P.els) { P.els.feedback.classList.add('hidden'); }
        }, 1400);
    };
    P.hideFeedback = function () {
        if (P.feedbackTimer) { clearTimeout(P.feedbackTimer); P.feedbackTimer = null; }
        if (P.els) { P.els.feedback.classList.add('hidden'); }
    };

    P.clearTimers = function () {
        if (P.osdTimer) { clearTimeout(P.osdTimer); P.osdTimer = null; }
        if (P.topTimer) { clearTimeout(P.topTimer); P.topTimer = null; }
        if (P.feedbackTimer) { clearTimeout(P.feedbackTimer); P.feedbackTimer = null; }
        if (P.seekTimer) { clearTimeout(P.seekTimer); P.seekTimer = null; }
        if (P.endTimer) { clearInterval(P.endTimer); P.endTimer = null; }
    };

    /* anteprima della sola barra in basso durante il salto con ◀ ▶ (OSD chiuso) */
    P.showSeekPreview = function () {
        if (!P.els || !P.opts || P.osdVisible || P.opts.mode !== 'vod') { return; }
        P.seekPreview = true;
        P.els.osd.classList.remove('hidden');
        P.els.osd.classList.add('pl-seek-mode');
        if (P.seekTimer) { clearTimeout(P.seekTimer); }
        P.seekTimer = setTimeout(function () {
            P.seekTimer = null;
            if (P.seekPreview) { P.hideSeekPreview(); }
        }, 2200);
    };

    P.hideSeekPreview = function () {
        P.seekPreview = false;
        if (P.seekTimer) { clearTimeout(P.seekTimer); P.seekTimer = null; }
        if (!P.els) { return; }
        P.els.osd.classList.remove('pl-seek-mode');
        if (!P.osdVisible) { P.els.osd.classList.add('hidden'); }
    };

    P.resetOsdTimer = function () {
        if (P.osdTimer) { clearTimeout(P.osdTimer); P.osdTimer = null; }
        if (!P.osdVisible) { return; }
        P.osdTimer = setTimeout(function () {
            P.osdTimer = null;
            P.hideOsd();
        }, P.paused ? 15000 : 6000);
    };

    P.previewTop = function () {
        if (!P.els) { return; }
        P.els.top.classList.remove('hidden');
        if (P.topTimer) { clearTimeout(P.topTimer); }
        P.topTimer = setTimeout(function () {
            P.topTimer = null;
            if (!P.osdVisible && P.els) { P.els.top.classList.add('hidden'); }
        }, 2600);
    };

    P.showOsd = function () {
        if (!P.els || !P.opts || P.overlay) { return; }
        P.seekPreview = false;
        if (P.seekTimer) { clearTimeout(P.seekTimer); P.seekTimer = null; }
        P.els.osd.classList.remove('pl-seek-mode');
        P.osdVisible = true;
        if (P.topTimer) { clearTimeout(P.topTimer); P.topTimer = null; }
        P.els.top.classList.remove('hidden');
        P.els.osd.classList.remove('hidden');
        P.els.clock.innerHTML = U.formatClock();
        P.updateButtonLabels();
        if (P.opts.mode === 'live') { P.renderEpgStrip(); } else { P.updateProgress(true); }
        var before = Focus.afterFocus;
        Focus.afterFocus = function (el) {
            if (el && el.getAttribute && P.els && P.els.buttons.contains(el)) {
                var a = el.getAttribute('data-act');
                if (a) { P.lastOsdAct = a; }
            }
            if (before) { before(el); }
        };
        var target = P.els.buttons.querySelector('[data-act="' + (P.lastOsdAct || 'playpause') + '"]') || P.els.buttons.querySelector('.pl-btn');
        if (target) { Focus.set(target, true); } else { Focus.focusFirst(); }
        P.resetOsdTimer();
    };

    P.hideOsd = function () {
        P.osdVisible = false;
        P.seekPreview = false;
        if (P.osdTimer) { clearTimeout(P.osdTimer); P.osdTimer = null; }
        if (P.topTimer) { clearTimeout(P.topTimer); P.topTimer = null; }
        if (P.seekTimer) { clearTimeout(P.seekTimer); P.seekTimer = null; }
        Focus.afterFocus = P._savedAfterFocus || null;
        if (!P.els) { return; }
        P.els.top.classList.add('hidden');
        P.els.osd.classList.remove('pl-seek-mode');
        P.els.osd.classList.add('hidden');
        if (Focus.current && P.root && P.root.contains(Focus.current) && !(P.overlay && P.overlay.el.contains(Focus.current))) {
            Focus.blur();
        }
    };

    /* ================================================================== *
     *  PROGRESSO / EPG STRIP
     * ================================================================== */
    P.updateProgress = function (force) {
        if (!P.els || !P.opts || P.opts.mode === 'live') { return; }
        var now = Date.now();
        if (!force && P._lastProg && (now - P._lastProg) < 250) { return; }
        P._lastProg = now;
        var dur = P.dur || 0, pos = P.pos || 0;
        if (dur > 0 && pos > dur) { pos = dur; }
        var pct = dur > 0 ? U.clamp(pos / dur, 0, 1) : 0;
        P.els.fill.style.width = (pct * 100).toFixed(2) + '%';
        P.els.knob.style.left = (pct * 100).toFixed(2) + '%';
        P.els.cur.innerHTML = U.formatTime(pos / 1000);
        P.els.dur.innerHTML = dur > 0 ? U.formatTime(dur / 1000) : '--:--';
    };

    P.loadLiveEpg = function () {
        if (!P.active || !P.opts || P.opts.mode !== 'live') { return; }
        var id = P.opts.epgId;
        if (!id) { P.epg = []; P.epgFor = 'none'; P.renderEpgStrip(); return; }
        if (P.epgFor === id && (P.epg !== null || P.epgLoading)) { return; }
        if (P.epgTried && P.epgTried[id] === 'fail') { P.epg = []; P.epgFor = id; P.renderEpgStrip(); return; }
        P.epgFor = id; P.epg = null; P.epgLoading = true;
        Data.getEpgShort(id, 3, function (err, list) {
            if (!P.active || !P.opts || P.opts.epgId !== id) { return; }
            P.epgLoading = false;
            if (err) { P.epg = []; if (P.epgTried) { P.epgTried[id] = 'fail'; } }
            else { P.epg = list || []; }
            if (P.osdVisible) { P.renderEpgStrip(); }
        });
    };

    P.renderEpgStrip = function () {
        if (!P.els || !P.opts) { return; }
        var el = P.els.epgStrip;
        if (P.opts.mode !== 'live') { el.classList.add('hidden'); return; }
        el.classList.remove('hidden');
        if (P.epg === null || P.epg === undefined) {
            el.innerHTML = '<div class="pl-epg-empty">' + Icons.get('guide') + '<span>Guida TV in caricamento...</span></div>';
            return;
        }
        if (!P.epg.length) {
            el.innerHTML = '<div class="pl-epg-empty">' + Icons.get('guide') + '<span>Guida TV non disponibile per questo canale</span></div>';
            return;
        }
        var nn = Data.nowNext(P.epg), now = Date.now(), cur = nn.now, next = nn.next, html = '';
        if (cur) {
            var st = cur.startTs ? U.formatClock(new Date(cur.startTs)) : '';
            var en = cur.endTs ? U.formatClock(new Date(cur.endTs)) : '';
            var pct = (cur.endTs > cur.startTs) ? U.clamp((now - cur.startTs) / (cur.endTs - cur.startTs), 0, 1) * 100 : 0;
            html += '<div class="pl-epg-now"><div class="pl-epg-lbl"><i></i>IN ONDA<span>' + st + (en ? ' – ' + en : '') + '</span></div>' +
                '<div class="pl-epg-title">' + esc(cur.title) + '</div>' +
                '<div class="pl-epg-pbar"><div style="width:' + pct.toFixed(1) + '%"></div></div></div>';
        }
        if (next) {
            html += '<div class="pl-epg-next"><div class="pl-epg-lbl">A SEGUIRE' + (next.startTs ? '<span>' + U.formatClock(new Date(next.startTs)) + '</span>' : '') + '</div>' +
                '<div class="pl-epg-title">' + esc(next.title) + '</div></div>';
        }
        if (!cur && !next) {
            html += '<div class="pl-epg-now"><div class="pl-epg-lbl">OGGI</div><div class="pl-epg-title">' + esc(P.epg[0].title) + '</div></div>';
        }
        el.innerHTML = html;
    };

    /* ================================================================== *
     *  AZIONI
     * ================================================================== */
    P.doAction = function (act) {
        if (!P.active) { return; }
        if (P.osdVisible) { P.resetOsdTimer(); }
        switch (act) {
            case 'playpause': P.togglePlay(); break;
            case 'rew': P.seekBy(-SEEK_MS); break;
            case 'ffw': P.seekBy(SEEK_MS); break;
            case 'prev': P.zap(-1); break;
            case 'next': P.zap(1); break;
            case 'audio': P.cycleAudio(); break;
            case 'subs': P.cycleSubtitles(); break;
            case 'aspect': P.cycleAspect(); break;
            case 'guide': P.openEpgOverlay(); break;
            case 'channels': P.openChannelList(); break;
            case 'help': P.openHelp(); break;
            case 'close': P.exit(); break;
        }
    };

    P.togglePlay = function () {
        if (!P.prepared) { return; }
        if (P.ended) { if (P.doReplay) { P.doReplay(); } return; }
        if (P.paused) {
            P.engine().play();
            P.paused = false; P.playing = true;
        } else {
            P.engine().pause();
            P.paused = true; P.playing = false;
            P.saveResumeNow();
        }
        P.updateButtonLabels();
    };

    P.seekBy = function (delta) {
        if (!P.prepared || !P.opts || P.opts.mode !== 'vod') { return; }
        var prev = P.pos || 0;
        var target = prev + delta;
        var max = P.dur > 0 ? Math.max(0, P.dur - 1000) : Math.max(0, target);
        target = U.clamp(target, 0, max);
        var seq = (P._seekSeq || 0) + 1;
        P._seekSeq = seq;
        P._seekPending = { target: target, until: Date.now() + (P.SEEK_HOLD_MS || 8000) };
        P.pos = target;
        P.updateProgress(true);
        if (!P.osdVisible) { P.showSeekPreview(); }
        P.flashFeedback((delta >= 0 ? '+' : '−') + Math.round(Math.abs(delta) / 1000) + 's');
        P.engine().seekTo(target, function (err, superseded) {
            if (!P.active || !P.opts || P._seekSeq !== seq || superseded) { return; }
            if (err) {
                P._seekPending = null;
                var cur = 0;
                try { cur = P.engine().getPosition() || 0; } catch (e0) { cur = 0; }
                P.pos = cur > 0 ? cur : prev;
                P.updateProgress(true);
                P.flashFeedback('Salto non supportato dal flusso');
                return;
            }
            var d = 0;
            try { d = P.engine().getDuration() || 0; } catch (e1) { d = 0; }
            if (d > 0 && Math.abs(d - (P.dur || 0)) > 1000) { P.dur = d; }
            P.pos = target;
            P.updateProgress(true);
        });
    };

    P.cycleAudio = function () {
        var list = P.tracks.audio;
        if (!list.length) { P.flashFeedback('Nessuna traccia audio disponibile'); return; }
        var i = -1, k;
        for (k = 0; k < list.length; k++) { if (list[k].index === P.curAudio) { i = k; } }
        var next = list[(i + 1) % list.length];
        if (P.engine().selectTrack('AUDIO', next.index)) {
            P.curAudio = next.index;
            P.updateButtonLabels();
            P.flashFeedback('Audio: ' + shortLang(next.info, 1));
        } else {
            P.flashFeedback('Cambio audio non riuscito');
        }
    };

    P.cycleSubtitles = function () {
        var list = [{ index: -1, info: 'Off' }].concat(P.tracks.text);
        if (list.length === 1) { P.flashFeedback('Nessun sottotitolo disponibile'); return; }
        var i = -1, k;
        for (k = 0; k < list.length; k++) { if (list[k].index === P.curText) { i = k; } }
        var next = list[(i + 1) % list.length];
        if (P.engine().selectTrack('TEXT', next.index)) {
            P.curText = next.index;
            P.updateButtonLabels();
            P.flashFeedback('Sottotitoli: ' + (next.index < 0 ? 'Off' : shortLang(next.info, 1)));
        } else {
            P.flashFeedback('Cambio sottotitoli non riuscito');
        }
    };

    P.cycleAspect = function () {
        P.aspectIdx = ((P.aspectIdx || 0) + 1) % ASPECTS.length;
        P.engine().setAspect(P.aspectIdx);
        P.updateButtonLabels();
        P.flashFeedback('Formato: ' + ASPECTS[P.aspectIdx].label);
    };

    P.zap = function (dir) {
        if (!P.opts || P.opts.mode !== 'live' || !P.opts.live) { return; }
        var live = P.opts.live, len = live.list.length;
        if (len < 2) { return; }
        P.tuneIndex((live.index + dir + len) % len);
    };

    /* CH+ / CH- : Live = zapping, Film = film succ./prec. dell'elenco, Episodi = episodio succ./prec. */
    P.stepContent = function (dir) {
        if (!P.opts) { return; }
        if (P.opts.mode === 'live') { P.zap(dir); return; }
        if (P.opts.kind === 'episode') { P.stepEpisode(dir); return; }
        if (P.opts.kind === 'movie') { P.stepMovie(dir); return; }
    };

    P.stepEpisode = function (dir) {
        var o = P.opts;
        if (!o || o.kind !== 'episode' || !o.series || !o.episode) { return; }
        var nx = dir > 0 ? o.next : o.prev;
        if (!nx || !nx.ep) {
            P.flashFeedback(dir > 0 ? 'Ultimo episodio disponibile' : 'Primo episodio disponibile');
            return;
        }
        P.saveResumeNow();
        P.playEpisode(o.series, nx.ep, 0);
    };

    P.switchMovie = function (q, dir) {
        if (!q || !q.list || !q.list.length) { return; }
        if (q.list.length < 2) { P.flashFeedback('Nessun altro film disponibile'); return; }
        var idx = q.index + dir;
        if (idx < 0 || idx >= q.list.length) {
            P.flashFeedback(dir > 0 ? 'Ultimo film della lista' : 'Primo film della lista');
            return;
        }
        var m = q.list[idx];
        if (!m) { return; }
        P.saveResumeNow();
        var info = (Data.detailCache && Data.detailCache['movie:' + m.id]) || null;
        P.playMovie(m, info, 0, { list: q.list, index: idx });
    };

    P.stepMovie = function (dir) {
        var o = P.opts;
        if (!o || o.kind !== 'movie') { return; }
        if (o.movieQueue) { P.switchMovie(o.movieQueue, dir); return; }
        if (o._queueBusy) { return; }
        var m = o.movie;
        if (!m) { return; }
        o._queueBusy = true;
        P.flashFeedback('Caricamento elenco...');
        var cat = (m.categoryId === undefined || m.categoryId === null || m.categoryId === '') ? null : m.categoryId;
        Data.loadStreams('movies', cat, function (err, list) {
            if (!P.active || P.opts !== o) { return; }
            o._queueBusy = false;
            if (err || !list || !list.length) {
                P.flashFeedback('Nessun altro film disponibile');
                return;
            }
            var idx = -1, i;
            for (i = 0; i < list.length; i++) {
                if (String(list[i].id) === String(m.id)) { idx = i; break; }
            }
            if (idx < 0) {
                P.flashFeedback('Nessun altro film disponibile');
                return;
            }
            o.movieQueue = { list: list, index: idx };
            P.hideFeedback();
            P.switchMovie(o.movieQueue, dir);
        });
    };

    P.tuneIndex = function (i) {
        var live = P.opts && P.opts.live;
        if (!live) { return; }
        var ch = live.list[i];
        if (!ch) { return; }
        P.clearTimers();
        P.hideFeedback();
        if (P.overlay) { P.closeOverlay(); }
        P.hideOsd();
        P.closeEngineOnly();
        live.index = i;
        P.urlIndex = 0;
        P._retrySame = 0;
        P._altGrace = false;
        P._liveLastPos = -1;
        P._liveStillSince = 0;
        P._liveGoodSince = 0;
        P._liveTries = 0;
        P.opts.title = ch.name;
        P.opts.poster = ch.icon || '';
        P.opts.epgId = ch.id;
        P.opts.urls = Data.client.getLiveUrls(ch);
        P.epg = null; P.epgFor = null; P.epgLoading = false;
        if (P.epgTried) { P.epgTried = {}; }
        P.pos = 0; P.dur = 0; P.ended = false;
        P.tracks = { audio: [], text: [], video: [] };
        P.curAudio = -1; P.curText = -1;
        P.updateOsdStatic();
        P.rebuildButtons();
        P.showLoading('Connessione a ' + ch.name + '...');
        P.loadCurrentUrl();
    };

    /* ================================================================== *
     *  TASTI DEL TELECOMANDO
     * ================================================================== */
    P.handleKey = function (code, e) {
        if (!P.active) { return false; }
        var K = KEY;

        /* Indietro e' gestito da Focus.back() -> onPop del root attivo */
        if (code === K.BACK || code === K.BACK_OLD || code === K.BACKSPACE || code === K.ESC) { return false; }

        if (P.overlay) {
            if (code === K.CHUP || code === K.CHDOWN) {
                if (actionHeld(code, e)) { return true; }
                if (P.opts && (P.opts.mode === 'live' || P.opts.mode === 'vod')) {
                    P.closeOverlay();
                    P.stepContent(code === K.CHUP ? 1 : -1);
                    return true;
                }
            }
            return false;
        }
        if (P.osdVisible) { P.resetOsdTimer(); }

        if (code === K.PLAYPAUSE) { P.togglePlay(); if (!P.osdVisible) { P.previewTop(); } return true; }
        if (code === K.PLAY) { if (P.prepared && P.paused) { P.togglePlay(); } if (!P.osdVisible) { P.previewTop(); } return true; }
        if (code === K.PAUSE) { if (P.prepared && !P.paused && !P.ended) { P.togglePlay(); } if (!P.osdVisible) { P.previewTop(); } return true; }
        if (code === K.STOP) { P.exit(); return true; }
        if (code === K.FF) {
            if (actionHeld(code, e)) { return true; }
            if (!P.opts) { return true; }
            if (P.opts.mode === 'live') { P.zap(1); }
            else if (P.prepared) { P.seekBy(SEEK_MS); if (!P.osdVisible) { P.previewTop(); } }
            return true;
        }
        if (code === K.RW) {
            if (actionHeld(code, e)) { return true; }
            if (!P.opts) { return true; }
            if (P.opts.mode === 'live') { P.zap(-1); }
            else if (P.prepared) { P.seekBy(-SEEK_MS); if (!P.osdVisible) { P.previewTop(); } }
            return true;
        }
        if (code === K.RED) { P.cycleAudio(); return true; }
        if (code === K.GREEN) { P.cycleSubtitles(); return true; }
        if (code === K.YELLOW) { P.cycleAspect(); return true; }
        if (code === K.BLUE) { if (P.opts && P.opts.mode === 'live') { P.openChannelList(); } return true; }
        if (code === K.INFO || code === K.GUIDE) {
            if (P.opts && P.opts.mode === 'live') { P.openEpgOverlay(); } else { P.openHelp(); }
            return true;
        }
        if (code === K.CHUP) { if (actionHeld(code, e)) { return true; } P.stepContent(1); return true; }
        if (code === K.CHDOWN) { if (actionHeld(code, e)) { return true; } P.stepContent(-1); return true; }

        if (code === K.ENTER) {
            if (!P.osdVisible) {
                if (e && e.repeat) { return true; }
                if (!P.prepared) { return true; }
                P.showOsd();
                return true;
            }
            return false; /* Focus attiva il pulsante selezionato */
        }
        if (code === K.LEFT || code === K.RIGHT) {
            if (P.osdVisible) { return false; }
            if (actionHeld(code, e)) { return true; }
            if (!P.prepared) { return true; }
            if (P.opts.mode === 'live') {
                P.zap(code === K.RIGHT ? 1 : -1);
            } else {
                P.seekBy(code === K.RIGHT ? SEEK_MS : -SEEK_MS);
                P.previewTop();
            }
            return true;
        }
        if (code === K.UP || code === K.DOWN) {
            if (P.osdVisible) {
                if (code === K.DOWN) {
                    if (actionHeld(code, e)) { return true; }
                    P.hideOsd(); return true;
                }
                return false;
            }
            if (actionHeld(code, e)) { return true; }
            if (!P.prepared) { return true; }
            if (P.opts.mode === 'live') {
                if (code === K.DOWN) { P.openChannelList(); } else { P.openEpgOverlay(); }
            } else {
                P.seekBy(code === K.UP ? SEEK_MS : -SEEK_MS);
                P.previewTop();
            }
            return true;
        }
        return false;
    };

    /* ================================================================== *
     *  EVENTI GLOBALI (click delegato, resize)
     * ================================================================== */
    P.bound = false;
    P.bindGlobalOnce = function () {
        P.bound = true;
        P.root.addEventListener('click', function (e) {
            if (!P.active) { return; }
            var b = U.closest(e.target, '.pl-btn');
            if (b && P.els && P.els.buttons.contains(b)) {
                P.doAction(b.getAttribute('data-act'));
                return;
            }
            if (P.overlay && P.overlay.el.contains(e.target)) {
                var t = U.closest(e.target, '[data-act]');
                if (t && P.overlay.onAct) { P.overlay.onAct(t.getAttribute('data-act'), t, e); }
            }
        });
        window.addEventListener('resize', function () {
            if (P.active && P.useAv) { STV.PlayerEngines.av.resize(); }
        });
        /* Rilascio dei tasti di salto/zapping (vedi actionHeld). */
        window.addEventListener('keyup', function (e) {
            var code = e.keyCode || e.which;
            if (P._heldKeys && P._heldKeys[code]) { delete P._heldKeys[code]; }
        });
        window.addEventListener('blur', function () { P._heldKeys = {}; });
        /* Salva la posizione quando la pagina va in background o viene chiusa
           (stessa strategia di KoolTV: pagehide + visibilitychange). */
        window.addEventListener('pagehide', function () {
            if (P.active) { P.saveResumeNow(); }
        });
        document.addEventListener('visibilitychange', function () {
            if (document.hidden && P.active) { P.saveResumeNow(); }
        });
    };

})(window, document);
