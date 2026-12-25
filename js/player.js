/* Stream TV - player.js : sessione player, motori, resume, API pubblica */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    STV.Player = STV.Player || {};
    var P = STV.Player;
    var U = STV.Util, Focus = STV.Focus, Data = STV.Data, Store = STV.Store;

    function $id(id) { return document.getElementById(id); }
    function esc(s) { return U.escapeHtml(s); }

    P.active = false;
    P.useAv = false;
    P.aspectIdx = 2; /* all'avvio sempre "Riempi" */
    P.loadToken = 0;
    /* Per quanto la barra tiene il punto d'arrivo in attesa che il motore
       arrivi davvero a destinazione (seek AVPlay lenti o senza callback). */
    P.SEEK_HOLD_MS = 8000;

    /* Sorveglianza del player (derivata da KoolTV):
       - _startTimer: un solo nuovo tentativo se prepareAsync non risponde;
       - _live*: riconnessione della diretta quando il tempo non avanza piu'. */
    P._startTimer = null;
    P._retrySame = 0;
    P._altGrace = false;
    P._liveReloadTimer = null;
    P._liveLastPos = -1;
    P._liveStillSince = 0;
    P._liveGoodSince = 0;
    P._liveTries = 0;

    P.engine = function () { return P.useAv ? STV.PlayerEngines.av : STV.PlayerEngines.html5; };

    /* ================================================================== *
     *  APERTURA / SESSIONE
     * ================================================================== */
    P.open = function (opts) {
        if (P.active) {
            /* Cambio diretto di contenuto con una sessione ancora aperta:
               prima di azzerare lo stato si salva la posizione raggiunta. */
            P.saveResumeNow();
            P.startSession(opts);
            return;
        }
        P.active = true;
        P.useAv = STV.PlayerEngines.av.available();
        P.aspectIdx = 2; /* ogni apertura parte da "Riempi" */
        P.loadToken = 0;
        P.root = $id('layer-player');
        P.ui = $id('player-ui');
        P.overlayEl = $id('pl-overlay');
        P.videoEl = $id('html5-video');
        if (!P.bound) { P.bindGlobalOnce(); }
        P._savedAfterFocus = Focus.afterFocus;
        P.root.classList.remove('hidden');
        document.documentElement.classList.add('player-active');
        document.body.classList.add('player-active');
        document.documentElement.classList.remove(P.useAv ? 'pl-html5' : 'pl-av');
        document.documentElement.classList.add(P.useAv ? 'pl-av' : 'pl-html5');
        Focus.pushRoot(P.root, function () { P.handleBack(); });
        Focus.onKey = P.handleKey;
        if (P.useAv) {
            P.videoEl.classList.add('hidden');
        } else {
            P.videoEl.classList.remove('hidden');
        }
        P.startSession(opts);
    };

    P.startSession = function (opts) {
        P.clearTimers();
        P.stopTick();
        P.clearSessionTimers();
        if (P.overlay) { P.closeOverlay(true); }
        P.overlayEl.className = 'pl-overlay hidden';
        P.overlayEl.innerHTML = '';
        P.closeEngineOnly(true);
        P.opts = opts;
        P.urlIndex = 0;
        P.ended = false;
        P.errorActive = false;
        P._retrySame = 0;
        P._altGrace = false;
        P._liveLastPos = -1;
        P._liveStillSince = 0;
        P._liveGoodSince = 0;
        P._liveTries = 0;
        P.pos = opts.startPosMs || 0;
        P.dur = 0;
        P.tracks = { audio: [], text: [], video: [] };
        P.curAudio = -1;
        P.curText = -1;
        P.epg = null;
        P.epgFor = null;
        P.epgLoading = false;
        P.epgTried = {};
        P.osdVisible = false;
        P.seekPreview = false;
        P.lastOsdAct = 'playpause';
        P._seekPending = null;
        P._seekSeq = (P._seekSeq || 0) + 1;
        if (Focus.current) { Focus.current.classList.remove('focused'); }
        Focus.current = null;
        P.buildUi();
        P.showLoading(opts.mode === 'live' ? 'Connessione al canale...' : 'Caricamento...');
        P.loadCurrentUrl();
    };

    P.clearSessionTimers = function () {
        if (P._startTimer) { clearTimeout(P._startTimer); P._startTimer = null; }
        if (P._liveReloadTimer) { clearTimeout(P._liveReloadTimer); P._liveReloadTimer = null; }
    };

    P.closeEngineOnly = function (keepSurface) {
        P.loadToken++;
        P.clearSessionTimers();
        if (P.engineStarted) {
            try { P.engine().close(keepSurface); } catch (e) { /* ignore */ }
            P.engineStarted = false;
        }
        P.stopTick();
        P.prepared = false;
        P.playing = false;
        P.paused = false;
        P.buffering = false;
        P._seekPending = null;
    };

    P.handleBack = function () {
        if (!P.active) { return; }
        if (P.osdVisible) { P.hideOsd(); return; }
        if (P.seekPreview) { P.hideSeekPreview(); return; }
        P.exit();
    };

    P.exit = function () {
        if (!P.active) { return; }
        P.saveResumeNow();
        P.active = false;
        P.clearTimers();
        P.stopTick();
        P.clearSessionTimers();
        P.overlay = null;
        P.overlayEl.className = 'pl-overlay hidden';
        P.overlayEl.innerHTML = '';
        P.closeEngineOnly(false);
        if (STV.PlayerEngines && STV.PlayerEngines.av && STV.PlayerEngines.av.release) {
            STV.PlayerEngines.av.release();
        }
        P.errorActive = false;
        P.ended = false;
        if (P.useAv) {
            P.videoEl.classList.add('hidden');
            try { P.videoEl.removeAttribute('src'); } catch (e0) { /* ignore */ }
        }
        P.ui.innerHTML = '';
        P.root.classList.add('hidden');
        document.documentElement.classList.remove('player-active');
        document.body.classList.remove('player-active');
        document.documentElement.classList.remove('pl-av');
        document.documentElement.classList.remove('pl-html5');
        Focus.onKey = null;
        Focus.afterFocus = P._savedAfterFocus || null;
        P._savedAfterFocus = null;
        var roots = Focus.roots, i, idx = -1;
        for (i = 0; i < roots.length; i++) { if (roots[i].el === P.root) { idx = i; break; } }
        if (idx !== -1) {
            var prev = roots[idx].prev;
            roots.length = idx;
            if (Focus.current) { Focus.current.classList.remove('focused'); }
            Focus.current = null;
            if (prev && document.body.contains(prev) && Focus.visible(prev) && Focus.rootEl().contains(prev)) {
                Focus.set(prev, true);
            } else {
                Focus.focusFirst();
            }
        }
        P.els = null;
        P.opts = null;
        P.root = null;
        P._heldKeys = {};
        STV.Events.emit('player:closed');
        if (P.onClosed) {
            var cb = P.onClosed;
            P.onClosed = null;
            try { cb(); } catch (e1) { if (window.console) { console.error(e1); } }
        }
    };

    /* ================================================================== *
     *  CARICAMENTO URL (con fallback tra URL candidati)
     * ================================================================== */
    P.loadCurrentUrl = function () {
        if (!P.active || !P.opts) { return; }
        P.clearSessionTimers();
        P.stopTick();
        P.prepared = false;
        P.playing = false;
        P.paused = false;
        P.buffering = false;
        P.errorActive = false;
        P._seekPending = null;
        P._altGrace = false;
        if (P.opts.mode === 'live') { P.pos = 0; P.dur = 0; }
        var token = ++P.loadToken;
        var url = P.opts.urls[P.urlIndex];
        var cb = {
            onPrepared: function () { if (token === P.loadToken) { P.onPrepared(); } },
            onError: function (e) { if (token === P.loadToken) { P.handleEngineError(e); } },
            onTime: function (ms) { if (token === P.loadToken) { P.onTime(ms); } },
            onBufferingStart: function () {
                if (token !== P.loadToken) { return; }
                P.buffering = true;
                if (P.prepared) { P.showLoading('Buffering...'); }
            },
            onBufferingProgress: function (p) { /* percentuale non mostrata */ },
            onBufferingComplete: function () {
                if (token !== P.loadToken) { return; }
                P.buffering = false;
                if (P.prepared) { P.hideLoading(); }
            },
            onEnded: function () { if (token === P.loadToken) { P.handleEnded(); } }
        };
        P.engineStarted = true;
        try {
            P.engine().open(url, cb, { live: P.opts.mode === 'live' });
        } catch (e) {
            P.handleEngineError(e);
        }
        /* Il retry di avvio a 8 secondi vale solo per i film/episodi: in
           Diretta l'alternativa (.m3u8 <-> .ts) la gestisce il motore, come
           in KoolTV, e un secondo timer colliderebbe con quella. */
        if (!P.errorActive && token === P.loadToken && P.opts.mode === 'vod') { P.armStartTimer(token); }
    };

    /* Se il motore non arriva a READY entro 8 secondi si riapre una volta
       lo stesso URL (come la sorveglianza avvio di KoolTV). */
    P.armStartTimer = function (token, delay) {
        P.clearSessionTimers();
        P._startTimer = setTimeout(function () {
            P._startTimer = null;
            if (!P.active || !P.opts || token !== P.loadToken || P.prepared || P.errorActive) { return; }
            if (P.opts.mode !== 'vod') { return; }
            if (P._retrySame >= 1) { return; }
            P._retrySame++;
            P.closeEngineOnly(true);
            P.showLoading('Nuovo tentativo...');
            P.loadCurrentUrl();
        }, delay || 8000);
    };

    function enginePos(eng) {
        var t = 0;
        try { t = eng.getPosition() || 0; } catch (e) { t = 0; }
        return t > 0 ? t : 0;
    }

    /* salto iniziale di ripresa: su alcuni firmware il primo seekTo subito dopo
       play() viene rifiutato (stato non ancora PLAYING), quindi si ritenta */
    function seekInitial(eng, startAt, attempt) {
        if (!P.active || !P.prepared || !P.opts || P.opts.mode !== 'vod' || P.opts.startPosMs !== startAt) { return; }
        var seq = ++P._seekSeq;
        P._seekPending = { target: startAt, until: Date.now() + (P.SEEK_HOLD_MS || 8000) };
        P.pos = startAt;
        eng.seekTo(startAt, function (err) {
            if (!P.active || !P.opts || P._seekSeq !== seq || P.opts.startPosMs !== startAt) { return; }
            if (err) {
                P._seekPending = null;
                if (attempt < 2 && P.prepared) {
                    setTimeout(function () {
                        if (!P.active || !P.opts || P._seekSeq !== seq || P.opts.startPosMs !== startAt) { return; }
                        seekInitial(eng, startAt, attempt + 1);
                    }, 450);
                } else {
                    P.pos = enginePos(eng);
                    P.updateProgress(true);
                    P.flashFeedback('Ripresa non supportata dal flusso');
                }
            } else {
                P.pos = startAt;
                if (P.osdVisible || P.seekPreview) { P.updateProgress(true); }
            }
        });
    }

    P.onPrepared = function () {
        if (!P.active || !P.opts) { return; }
        var eng = P.engine();
        P.clearSessionTimers();
        P.prepared = true;
        P.hideLoading();
        P.dur = eng.getDuration() || 0;
        if (!P.dur && P.opts.durationHintSec) { P.dur = P.opts.durationHintSec * 1000; }
        P.tracks = P.parseTracks(eng.getTracks());
        P.curAudio = P.tracks.audio.length ? P.tracks.audio[0].index : -1;
        P.curText = -1;
        if (P.tracks.text.length) { eng.selectTrack('TEXT', -1); }
        eng.play();
        P.playing = true;
        P.paused = false;
        P.ended = false;
        P._liveLastPos = -1;
        P._liveStillSince = Date.now();
        P._liveGoodSince = Date.now();
        if (P.opts.mode === 'vod' && P.opts.startPosMs > 0) {
            seekInitial(eng, P.opts.startPosMs, 0);
        }
        P.updateButtonLabels();
        P.startTick();
        if (P.osdVisible) { P.updateProgress(true); }
        else { P.previewTop(); }
        if (P.opts.mode === 'live') { P.loadLiveEpg(); }
    };

    P.handleEngineError = function (e) {
        if (!P.active || !P.opts) { return; }
        /* In Diretta il motore ha gia' provato l'altro formato del canale:
           se anche quello e' fallito si va subito al riquadro d'errore,
           senza riprovare gli altri URL della lista. */
        var altDone = P.useAv && STV.PlayerEngines.av.altTried;
        P.closeEngineOnly();
        P.hideLoading();
        if (!(P.opts.mode === 'live' && altDone) && P.urlIndex + 1 < P.opts.urls.length) {
            P.urlIndex++;
            P._retrySame = 0;
            P._altGrace = false;
            P.showLoading('Nuovo tentativo...');
            P.loadCurrentUrl();
            return;
        }
        P.showErrorOverlay();
    };

    P.retry = function () {
        if (!P.active || !P.opts) { return; }
        P.hideOsd(true);
        P.urlIndex = 0;
        P.ended = false;
        P._retrySame = 0;
        P._altGrace = false;
        P._liveLastPos = -1;
        P._liveStillSince = 0;
        P._liveGoodSince = 0;
        P._liveTries = 0;
        if (P.opts.mode === 'vod') {
            P.opts.startPosMs = P.pos > 0 ? P.pos : (P.opts.startPosMs || 0);
        } else {
            P.opts.startPosMs = 0;
        }
        P.showLoading('Nuovo tentativo...');
        P.loadCurrentUrl();
    };

    /* ================================================================== *
     *  TEMPO / RESUME
     * ================================================================== */
    P.onTime = function (ms) {
        if (P._seekPending) {
            var sk = P._seekPending;
            if (Math.abs(ms - sk.target) <= 3000) {
                P._seekPending = null;
            } else if (Date.now() < sk.until) {
                return; /* posizione vecchia riportata dal motore durante il salto */
            } else {
                P._seekPending = null;
            }
        }
        P.pos = ms;
        if ((P.osdVisible || P.seekPreview) && P.opts.mode === 'vod') { P.updateProgress(); }
    };

    P.startTick = function () {
        P.stopTick();
        P._tickCount = 0;
        P.tickTimer = setInterval(function () { P.tick(); }, 1000);
    };

    P.stopTick = function () {
        if (P.tickTimer) { clearInterval(P.tickTimer); P.tickTimer = null; }
    };

    P.tick = function () {
        if (!P.active || !P.prepared || !P.els) { return; }
        if (P.osdVisible) {
            P.els.clock.innerHTML = U.formatClock();
            if (P.opts.mode === 'live') { P.renderEpgStrip(); }
        }
        if (P.opts.mode === 'vod') {
            P._tickCount++;
            if (P._tickCount % 5 === 0) { P.saveResumeNow(); }
        } else {
            P.watchLive();
        }
    };

    /* Riconnessione della diretta (dal riaggancio di KoolTV): se il tempo
       non avanza per 12 secondi si riapre lo stesso canale, con un numero
       limitato di tentativi. Pausa e pannelli aperti non contano. */
    P.watchLive = function () {
        if (!P.active || !P.opts || P.opts.mode !== 'live') { return; }
        if (!P.prepared || P.paused || P.ended || P.overlay) {
            P._liveLastPos = P.pos || 0;
            P._liveStillSince = 0;
            return;
        }
        var now = Date.now(), pos = P.pos || 0;
        if (pos !== P._liveLastPos) {
            P._liveLastPos = pos;
            P._liveStillSince = now;
            if (P._liveGoodSince && now - P._liveGoodSince >= 30000) {
                P._liveGoodSince = now;
                P._liveTries = 0;
            }
            return;
        }
        if (!P._liveStillSince) { P._liveStillSince = now; return; }
        if (now - P._liveStillSince < 12000) { return; }
        P.reconnectLive();
    };

    P.reconnectLive = function () {
        if (!P.active || !P.opts || P.opts.mode !== 'live') { return; }
        P._liveStillSince = 0;
        if (P._liveTries >= 5) { P.showErrorOverlay(); return; }
        P._liveTries++;
        if (P.osdVisible) { P.hideOsd(); }
        P.showLoading(P._liveTries <= 1 ? 'Riconnessione...' : 'Riconnessione (' + P._liveTries + ')...');
        P.closeEngineOnly(true);
        P._liveReloadTimer = setTimeout(function () {
            P._liveReloadTimer = null;
            if (!P.active || !P.opts || P.opts.mode !== 'live') { return; }
            P.loadCurrentUrl();
        }, 1200);
    };

    P.saveResumeNow = function () {
        if (!P.active || !P.opts || !P.prepared || P.ended) { return; }
        if (P.opts.mode !== 'vod' || !P.opts.resumeKey || !P.opts.resumeTpl) { return; }
        var posMs = P.pos || 0, durMs = P.dur || 0;
        if (P._seekPending) {
            /* Salto ancora in corso: P.pos e' solo il punto d'arrivo chiesto,
               per il salvataggio vale la posizione reale riportata dal motore. */
            var real = 0;
            try { real = P.engine().getPosition() || 0; } catch (ePos) { real = 0; }
            if (real > 0) { posMs = real; }
        }
        var key = P.opts.resumeKey;
        if (durMs > 0 && posMs >= durMs - 15000) {
            Store.removeResume(key);
            Store.markWatched(key);
            return;
        }
        if (posMs < 15000) {
            if (Store.getResume(key)) { Store.removeResume(key); }
            return;
        }
        var tpl = P.opts.resumeTpl;
        Store.saveResume({
            key: key, kind: tpl.kind, refId: tpl.refId,
            pos: Math.floor(posMs / 1000), dur: Math.floor(durMs / 1000), snap: tpl.snap
        });
    };

    P.handleEnded = function () {
        if (!P.active || !P.opts || P.ended) { return; }
        if (P.opts.mode === 'live') { return; }
        P.ended = true;
        P.playing = false;
        P.paused = false;
        P.dur = P.dur || P.pos;
        P.stopTick();
        P.clearTimers();
        P.hideOsd(true);
        if (P.opts.resumeKey) {
            Store.removeResume(P.opts.resumeKey);
            Store.markWatched(P.opts.resumeKey);
        }
        P.showEndOverlay();
    };

    /* ================================================================== *
     *  API PUBBLICHE (Live / Film / Episodi)
     * ================================================================== */
    P.playLive = function (list, index, categoryName) {
        var ch = list && list[index];
        if (!ch) { return; }
        P.open({
            mode: 'live', kind: 'live',
            title: ch.name, subtitle: categoryName || 'Live',
            poster: ch.icon || '',
            urls: Data.client.getLiveUrls(ch),
            epgId: ch.id, startPosMs: 0,
            live: { list: list, index: index, categoryName: categoryName || '' }
        });
    };

    function normMovieQueue(movie, queue) {
        var list, idx, i;
        if (!queue || !queue.list || !queue.list.length) { return null; }
        list = queue.list;
        idx = parseInt(queue.index, 10);
        if (isNaN(idx) || idx < 0 || idx >= list.length || !list[idx] || String(list[idx].id) !== String(movie.id)) {
            idx = -1;
            for (i = 0; i < list.length; i++) {
                if (list[i] && String(list[i].id) === String(movie.id)) { idx = i; break; }
            }
        }
        if (idx < 0) { return null; }
        return { list: list, index: idx };
    }

    P.playMovie = function (movie, info, startPosMs, queue) {
        if (!movie) { return; }
        info = info || {};
        var title = info.title || movie.name || 'Film';
        var poster = info.poster || movie.icon || '';
        var year = movie.year || info.year || '';
        var ext = info.ext || movie.ext || 'mp4';
        var urlRef = { id: movie.id, ext: ext, url: movie.url || '' };
        var mq = normMovieQueue(movie, queue);
        var curMovie = {
            id: movie.id, name: movie.name || title, icon: movie.icon || poster,
            categoryId: movie.categoryId === undefined || movie.categoryId === null ? '' : String(movie.categoryId),
            year: year, ext: ext, url: movie.url || ''
        };
        P.open({
            mode: 'vod', kind: 'movie',
            title: title, subtitle: year ? ('Film · ' + year) : 'Film',
            poster: poster,
            urls: [Data.client.getMovieUrl(urlRef)],
            startPosMs: startPosMs || 0,
            resumeKey: 'movie:' + movie.id,
            resumeTpl: {
                kind: 'movie', refId: movie.id,
                snap: { movieId: movie.id, title: title, poster: poster, year: year, ext: ext, url: movie.url || '', categoryId: curMovie.categoryId }
            },
            durationHintSec: info.durationSec || 0,
            movie: curMovie,
            movieQueue: mq
        });
    };

    function nextEpisode(series, ep) {
        var i, j, s, list;
        if (!series || !series.seasons) { return null; }
        for (i = 0; i < series.seasons.length; i++) {
            s = series.seasons[i];
            list = s.episodes || [];
            for (j = 0; j < list.length; j++) {
                if (String(list[j].id) === String(ep.id)) {
                    if (j + 1 < list.length) { return { ep: list[j + 1], season: s.season }; }
                    if (i + 1 < series.seasons.length) {
                        var ns = series.seasons[i + 1];
                        if (ns.episodes && ns.episodes.length) { return { ep: ns.episodes[0], season: ns.season }; }
                    }
                    return null;
                }
            }
        }
        return null;
    }

    function prevEpisode(series, ep) {
        var i, j, s, list;
        if (!series || !series.seasons) { return null; }
        for (i = 0; i < series.seasons.length; i++) {
            s = series.seasons[i];
            list = s.episodes || [];
            for (j = 0; j < list.length; j++) {
                if (String(list[j].id) === String(ep.id)) {
                    if (j > 0) { return { ep: list[j - 1], season: s.season }; }
                    if (i > 0) {
                        var ps = series.seasons[i - 1];
                        var plist = ps.episodes || [];
                        if (plist.length) { return { ep: plist[plist.length - 1], season: ps.season }; }
                    }
                    return null;
                }
            }
        }
        return null;
    }

    function episodeOpts(series, ep, startPosMs) {
        var next = nextEpisode(series, ep);
        var prev = prevEpisode(series, ep);
        var url = Data.client.getEpisodeUrl(ep);
        var sub = 'Stagione ' + ep.season + ' · Episodio ' + ep.episodeNum + (ep.title ? ' — ' + ep.title : '');
        return {
            mode: 'vod', kind: 'episode',
            title: series.name, subtitle: sub, poster: series.cover || '',
            urls: [url], startPosMs: startPosMs || 0,
            resumeKey: 'episode:' + ep.id,
            resumeTpl: {
                kind: 'episode', refId: ep.id,
                snap: {
                    seriesId: series.id, seriesName: series.name, poster: series.cover || '',
                    season: ep.season, epNum: ep.episodeNum, epId: ep.id, epTitle: ep.title || '',
                    epImage: ep.image || '', ext: ep.ext || 'mp4', url: ep.url || ''
                }
            },
            series: series, episode: ep, next: next, prev: prev,
            durationHintSec: ep.durationSec || 0
        };
    }

    P.playEpisode = function (series, ep, startPosMs) {
        if (!series || !ep) { return; }
        P.open(episodeOpts(series, ep, startPosMs));
    };

    function findEpisodeById(seasons, id) {
        var i, j, list;
        for (i = 0; i < seasons.length; i++) {
            list = seasons[i].episodes || [];
            for (j = 0; j < list.length; j++) { if (String(list[j].id) === String(id)) { return list[j]; } }
        }
        return null;
    }

    function findEpisodeByNumber(seasons, season, num) {
        var i, j, list;
        for (i = 0; i < seasons.length; i++) {
            if (seasons[i].season !== season) { continue; }
            list = seasons[i].episodes || [];
            for (j = 0; j < list.length; j++) { if (Number(list[j].episodeNum) === Number(num)) { return list[j]; } }
        }
        return null;
    }

    /* Riprende un elemento di "Continua a guardare" */
    P.resumeFromEntry = function (entry) {
        if (!entry || !entry.snap) { return; }
        var s = entry.snap, posMs = (entry.pos || 0) * 1000;
        if (entry.kind === 'movie') {
            P.playMovie(
                { id: s.movieId, name: s.title, icon: s.poster, year: s.year, ext: s.ext, url: s.url, categoryId: s.categoryId || '' },
                { title: s.title, poster: s.poster, year: s.year, ext: s.ext, durationSec: 0 },
                posMs
            );
            return;
        }
        if (!s.seriesId) { return; }
        STV.UI.toast('Apertura episodio...');
        Data.getSeriesInfo(s.seriesId, function (err, data) {
            if (err || !data || !data.seasons || !data.seasons.length) {
                if (!err && data && data.seasons) { /* vuoto */ } else if (Data.client.kind === 'xtream') {
                    /* fallback: episodio singolo senza informazioni serie */
                }
                P.playEpisodeSnapshot(entry);
                return;
            }
            var ep = findEpisodeById(data.seasons, s.epId) || findEpisodeByNumber(data.seasons, s.season, s.epNum);
            if (!ep) { P.playEpisodeSnapshot(entry); return; }
            var series = { id: s.seriesId, name: s.seriesName || 'Serie TV', cover: s.poster || '', seasons: data.seasons };
            P.playEpisode(series, ep, posMs);
        });
    };

    P.playEpisodeSnapshot = function (entry) {
        var s = entry.snap, posMs = (entry.pos || 0) * 1000;
        var ep = {
            id: s.epId, season: s.season, episodeNum: s.epNum, title: s.epTitle || '',
            ext: s.ext || 'mp4', image: s.epImage || '', url: s.url || '',
            plot: '', durationText: '', durationSec: 0, rating: '', airDate: ''
        };
        var series = { id: s.seriesId, name: s.seriesName || 'Serie TV', cover: s.poster || '', seasons: [{ season: s.season, episodes: [ep] }] };
        P.playEpisode(series, ep, posMs);
    };

})(window, document);
