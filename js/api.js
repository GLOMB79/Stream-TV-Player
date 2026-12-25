/* Stream TV - api.js : client Xtream Codes, client M3U, normalizzazione dati */
(function (window) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util;

    /* ================================================================== *
     *  XHR helpers
     * ================================================================== */
    function xhrText(url, timeout, cb) {
        var x = new XMLHttpRequest();
        var done = false;
        function finish(err, data) {
            if (done) { return; }
            done = true;
            cb(err, data);
        }
        try { x.open('GET', url, true); } catch (e) { finish(e); return; }
        x.timeout = timeout || 25000;
        try { x.setRequestHeader('Accept', '*/*'); } catch (e2) { /* ignore */ }
        x.onreadystatechange = function () {
            if (x.readyState !== 4) { return; }
            var st = x.status;
            if ((st >= 200 && st < 300) || (st === 0 && x.responseText)) {
                finish(null, x.responseText || '');
            } else {
                finish(new Error('Errore server (HTTP ' + st + ')'));
            }
        };
        x.ontimeout = function () { finish(new Error('Timeout della connessione')); };
        x.onerror = function () { finish(new Error('Errore di rete')); };
        try { x.send(null); } catch (e3) { finish(e3); }
    }

    function xhrJson(url, timeout, cb) {
        xhrText(url, timeout, function (err, text) {
            if (err) { cb(err); return; }
            var t = String(text || '').replace(/^\uFEFF/, '');
            var data;
            try { data = JSON.parse(t); } catch (e) {
                cb(new Error('Risposta non valida dal server'));
                return;
            }
            cb(null, data);
        });
    }

    function asArray(v) {
        if (!v) { return []; }
        if (Object.prototype.toString.call(v) === '[object Array]') { return v; }
        if (typeof v === 'object') {
            var out = [], k;
            for (k in v) { if (v.hasOwnProperty(k)) { out.push(v[k]); } }
            return out;
        }
        return [];
    }

    /* Riconosce le categorie usate come separatori/indici dai provider Xtream
       (es. "---- Italia ----", "=== example ===", "★★★★ SPORT ★★★★", "-----"). */
    var DECO_SOFT = '()[]{}<>';
    var DECO_HARD = '-=*#_~|+?!.,:;/\\\'"`^§¤°´•·…«»‹›';
    function isSpaceChar(ch) {
        return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\u00A0';
    }
    function decoKind(ch) {
        if (!ch) { return 0; }
        var c = ch.charCodeAt(0);
        if (DECO_SOFT.indexOf(ch) !== -1) { return 2; }
        if (DECO_HARD.indexOf(ch) !== -1) { return 1; }
        if (c >= 0x2010 && c <= 0x2015) { return 1; } /* trattini tipografici */
        if (c >= 0x2018 && c <= 0x201F) { return 1; } /* virgolette tipografiche */
        if (c >= 0x2190 && c <= 0x21FF) { return 1; } /* frecce */
        if (c >= 0x2500 && c <= 0x257F) { return 1; } /* box drawing (─ ═ ecc.) */
        if (c >= 0x2580 && c <= 0x259F) { return 1; } /* blocchi (▀ ▄ ▬ ecc.) */
        if (c >= 0x25A0 && c <= 0x27BF) { return 1; } /* forme geometriche, simboli, dingbat */
        if (c >= 0x2B00 && c <= 0x2BFF) { return 1; } /* frecce/stelle aggiuntive */
        if (c >= 0x3008 && c <= 0x3011) { return 1; } /* parentesi CJK */
        if (c >= 0x3014 && c <= 0x301B) { return 1; }
        return 0;
    }
    function isIndexCategoryName(name) {
        var s = U.trim(String(name === null || name === undefined ? '' : name));
        var n = s.length, i, ch, k;
        var lead = 0, trail = 0, leadHard = 0, trailHard = 0;
        if (!n) { return false; }
        for (i = 0; i < n; i++) {
            ch = s.charAt(i);
            if (isSpaceChar(ch)) { continue; }
            k = decoKind(ch);
            if (!k) { break; }
            lead++;
            if (k === 1) { leadHard++; }
        }
        if (i >= n) { return true; } /* solo simboli/decorazioni */
        for (i = n - 1; i >= 0; i--) {
            ch = s.charAt(i);
            if (isSpaceChar(ch)) { continue; }
            k = decoKind(ch);
            if (!k) { break; }
            trail++;
            if (k === 1) { trailHard++; }
        }
        if (lead > 0 && trail > 0) {
            /* simboli "forti" (trattini, uguali, stelle, pipe, ecc.) o parentesi ripetute */
            if (leadHard > 0 || trailHard > 0) { return true; }
            if (lead >= 2 || trail >= 2) { return true; }
            return false; /* singola coppia di parentesi tipo "(4K)" resta */
        }
        /* fence decorativo solo su un lato, es. "---- ITALIA" o "SPORT ----" */
        if (lead >= 3 || trail >= 3) { return true; }
        return false;
    }

    function parseRating(r, r5) {
        var n = parseFloat(String(r === null || r === undefined ? '' : r).replace(',', '.'));
        if (!isNaN(n) && n > 0) { return (Math.round(Math.min(10, n) * 10) / 10).toFixed(1); }
        var n5 = parseFloat(String(r5 === null || r5 === undefined ? '' : r5).replace(',', '.'));
        if (!isNaN(n5) && n5 > 0) { return (Math.round(Math.min(10, n5 * 2) * 10) / 10).toFixed(1); }
        return '';
    }

    function pickBackdrop(bp) {
        if (!bp) { return ''; }
        if (typeof bp === 'string') {
            var t = U.trim(bp);
            if (t.charAt(0) === '[') {
                try { var a = JSON.parse(t); return a && a.length ? String(a[0]) : ''; } catch (e) { return t; }
            }
            if (t.charAt(0) === '{') { return ''; }
            return t;
        }
        if (Object.prototype.toString.call(bp) === '[object Array]') { return bp.length ? String(bp[0]) : ''; }
        return '';
    }

    function extractYear(s) {
        var m = String(s || '').match(/\b(19\d{2}|20\d{2})\b/);
        return m ? m[1] : '';
    }

    function toMs(v) {
        var n = parseInt(v, 10);
        if (!n || isNaN(n)) { return 0; }
        if (n > 1000000000000) { return n; }
        if (n > 1000000000) { return n * 1000; }
        return 0;
    }

    function normEpgListings(data) {
        var arr = data && data.epg_listings ? asArray(data.epg_listings) : [];
        var out = [], seen = {}, i, ep, title, desc, st, et, item, key;
        for (i = 0; i < arr.length; i++) {
            ep = arr[i];
            if (!ep) { continue; }
            title = U.cleanText(U.decodeMaybeBase64(ep.title || ''));
            if (!title) { continue; }
            desc = U.cleanText(U.decodeMaybeBase64(ep.description || ''));
            st = toMs(ep.start_timestamp) || U.parseServerDate(ep.start);
            et = toMs(ep.stop_timestamp) || U.parseServerDate(ep.end);
            if (st && !et && ep.duration) { et = st + (parseInt(ep.duration, 10) || 0) * 1000; }
            if (!st && et) { st = et; }
            key = title + '|' + st;
            if (seen[key]) { continue; }
            seen[key] = true;
            item = { title: title, desc: desc, startTs: st, endTs: et, start: ep.start || '', end: ep.end || '' };
            out.push(item);
        }
        out.sort(function (a, b) { return (a.startTs || 0) - (b.startTs || 0); });
        return out;
    }

    /* ================================================================== *
     *  CLIENT XTREAM CODES
     * ================================================================== */
    function ApiClient(profile) {
        this.kind = 'xtream';
        this.profile = profile;
        this.host = U.normalizeHost(profile.host || '');
        this.username = profile.username || '';
        this.password = profile.password || '';
        this.userInfo = null;
        this.serverInfo = null;
        this.timeout = 30000;
        /* categorie-indice scartate (--- Italia ---, === example ===, ...) per tipo:
           anche i flussi che vi appartengono non devono comparire nella griglia */
        this._hiddenCats = { live: {}, movies: {}, series: {} };
        this.base = this.host + '/player_api.php?username=' + encodeURIComponent(this.username) +
            '&password=' + encodeURIComponent(this.password);
    }

    ApiClient.prototype._api = function (action, params, cb) {
        var url = this.base, k;
        if (action) { url += '&action=' + encodeURIComponent(action); }
        if (params) {
            for (k in params) {
                if (params.hasOwnProperty(k) && params[k] !== null && params[k] !== undefined && params[k] !== '') {
                    url += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
                }
            }
        }
        xhrJson(url, this.timeout, cb);
    };

    ApiClient.prototype.auth = function (cb) {
        var self = this;
        this._api('', null, function (err, data) {
            if (err) { cb(err); return; }
            if (!data || typeof data !== 'object') { cb(new Error('Risposta del server non valida')); return; }
            var ui = data.user_info;
            if (!ui || typeof ui !== 'object') { cb(new Error('Credenziali non valide')); return; }
            if (ui.auth === 0 || ui.auth === '0' || ui.auth === false) { cb(new Error('Credenziali non valide')); return; }
            if (ui.status && String(ui.status).toLowerCase() !== 'active') {
                cb(new Error('Account non attivo: ' + ui.status));
                return;
            }
            self.userInfo = ui;
            self.serverInfo = data.server_info || {};
            cb(null, { userInfo: ui, serverInfo: self.serverInfo });
        });
    };

    ApiClient.prototype.getCategories = function (kind, cb) {
        var action = kind === 'live' ? 'get_live_categories' : kind === 'movies' ? 'get_vod_categories' : 'get_series_categories';
        var self = this;
        this._api(action, null, function (err, data) {
            if (err) { cb(err); return; }
            var arr = asArray(data), out = [], i, c, cname, cid;
            var hidden = self._hiddenCats[kind] || (self._hiddenCats[kind] = {});
            for (i = 0; i < arr.length; i++) {
                c = arr[i];
                if (!c || c.category_id === undefined) { continue; }
                cid = String(c.category_id);
                cname = U.cleanText(c.category_name || '');
                if (cname && isIndexCategoryName(cname)) { hidden[cid] = true; continue; }
                out.push({ id: cid, name: cname || 'Senza categoria' });
            }
            cb(null, out);
        });
    };

    ApiClient.prototype.getStreams = function (kind, catId, cb) {
        var action = kind === 'live' ? 'get_live_streams' : kind === 'movies' ? 'get_vod_streams' : 'get_series';
        var params = catId !== null && catId !== undefined && catId !== '' ? { category_id: catId } : null;
        var hidden = this._hiddenCats[kind] || {};
        this._api(action, params, function (err, data) {
            if (err) { cb(err); return; }
            var arr = asArray(data), out = [], i, s, item, cid;
            for (i = 0; i < arr.length; i++) {
                s = arr[i];
                if (!s) { continue; }
                if (kind === 'live') {
                    if (s.stream_id === undefined) { continue; }
                    item = {
                        id: String(s.stream_id), name: U.cleanText(s.name || ('Canale ' + s.stream_id)),
                        icon: s.stream_icon || '', categoryId: String(s.category_id === undefined ? '' : s.category_id),
                        epgId: s.epg_channel_id || '', num: s.num || 0
                    };
                } else if (kind === 'movies') {
                    if (s.stream_id === undefined) { continue; }
                    item = {
                        id: String(s.stream_id), name: U.cleanText(s.name || ('Film ' + s.stream_id)),
                        icon: s.stream_icon || s.cover || '', categoryId: String(s.category_id === undefined ? '' : s.category_id),
                        rating: parseRating(s.rating, s.rating_5based), year: extractYear(s.name) || (s.year ? String(s.year) : ''),
                        ext: s.container_extension || 'mp4'
                    };
                } else {
                    if (s.series_id === undefined) { continue; }
                    item = {
                        id: String(s.series_id), name: U.cleanText(s.name || ('Serie ' + s.series_id)),
                        icon: s.cover || '', categoryId: String(s.category_id === undefined ? '' : s.category_id),
                        plot: U.cleanText(s.plot || ''), cast: U.cleanText(s.cast || ''), director: U.cleanText(s.director || ''),
                        genre: U.cleanText(s.genre || ''), year: extractYear(s.releaseDate || s.release_date || s.name || ''),
                        rating: parseRating(s.rating, s.rating_5based), backdrop: pickBackdrop(s.backdrop_path),
                        trailer: s.youtube_trailer || '', runtime: U.cleanText(s.episode_run_time || '')
                    };
                }
                cid = item && item.categoryId !== undefined ? String(item.categoryId) : '';
                if (!item || (cid && hidden[cid]) || isIndexCategoryName(item.name || '')) { continue; }
                out.push(item);
            }
            cb(null, out);
        });
    };

    ApiClient.prototype.getMovieInfo = function (id, cb) {
        this._api('get_vod_info', { vod_id: id }, function (err, data) {
            if (err) { cb(err); return; }
            if (!data || typeof data !== 'object' || (!data.info && !data.movie_data)) {
                cb(new Error('Dettagli del film non disponibili'));
                return;
            }
            var i = data.info || {}, m = data.movie_data || {};
            var durSec = parseInt(i.duration_secs, 10) || 0;
            if (!durSec) { durSec = U.parseDurationToSec(i.duration || ''); }
            var info = {
                id: String(id),
                title: U.cleanText(i.name || i.o_name || m.name || ''),
                originalTitle: U.cleanText(i.o_name || ''),
                poster: i.movie_image || i.cover_big || '',
                backdrop: pickBackdrop(i.backdrop_path) || i.movie_image || i.cover_big || '',
                plot: U.cleanText(i.description || i.plot || ''),
                cast: U.cleanText(i.actors || i.cast || ''),
                director: U.cleanText(i.director || ''),
                genre: U.cleanText(i.genre || ''),
                year: extractYear(i.releasedate || i.release_date || i.name || ''),
                releaseDate: U.cleanText(i.releasedate || ''),
                durationSec: durSec,
                durationText: U.formatDuration(durSec) || U.cleanText(i.duration || ''),
                rating: parseRating(i.rating, i.rating_5based),
                country: U.cleanText(i.country || ''),
                trailer: i.youtube_trailer || '',
                age: U.cleanText(i.age || ''),
                ext: m.container_extension || i.container_extension || 'mp4'
            };
            cb(null, info);
        });
    };

    ApiClient.prototype.getSeriesInfo = function (id, cb) {
        this._api('get_series_info', { series_id: id }, function (err, data) {
            if (err) { cb(err); return; }
            if (!data || typeof data !== 'object') { cb(new Error('Dettagli della serie non disponibili')); return; }
            var info = data.info || {};
            var eps = data.episodes;
            var map = {};
            var i, arr, raw, ei, s, n, epObj, keys, seasons = [], si;

            function addEp(r, fallbackSeason) {
                if (!r) { return; }
                ei = r.info || {};
                s = parseInt(r.season, 10);
                if (isNaN(s)) { s = parseInt(fallbackSeason, 10); }
                if (isNaN(s)) { s = parseInt(ei.season, 10); }
                if (isNaN(s)) { s = 1; }
                n = parseFloat(r.episode_num);
                if (isNaN(n)) { n = (map[s] ? map[s].length + 1 : 1); }
                var dsec = parseInt(ei.duration_secs, 10);
                if (isNaN(dsec) || !dsec) { dsec = U.parseDurationToSec(ei.duration || ''); }
                epObj = {
                    id: String(r.id !== undefined && r.id !== null ? r.id : (r.stream_id !== undefined ? r.stream_id : '')),
                    season: s, episodeNum: n,
                    title: U.cleanText(r.title || ei.name || ('Episodio ' + n)),
                    ext: r.container_extension || ei.container_extension || 'mp4',
                    plot: U.cleanText(ei.plot || ei.description || ''),
                    durationText: U.formatDuration(dsec) || U.cleanText(ei.duration || ''),
                    durationSec: dsec || 0,
                    image: ei.movie_image || r.movie_image || '',
                    rating: parseRating(ei.rating, ei.rating_5based),
                    airDate: U.cleanText(ei.airdate || ei.releasedate || '')
                };
                if (!map[s]) { map[s] = []; }
                map[s].push(epObj);
            }

            if (Object.prototype.toString.call(eps) === '[object Array]') {
                for (i = 0; i < eps.length; i++) { addEp(eps[i], null); }
            } else if (eps && typeof eps === 'object') {
                keys = Object.keys(eps);
                for (i = 0; i < keys.length; i++) {
                    arr = eps[keys[i]];
                    if (Object.prototype.toString.call(arr) !== '[object Array]') { continue; }
                    for (var j = 0; j < arr.length; j++) { addEp(arr[j], keys[i]); }
                }
            }
            keys = Object.keys(map);
            keys.sort(function (a, b) { return Number(a) - Number(b); });
            for (si = 0; si < keys.length; si++) {
                var list = map[keys[si]];
                list.sort(function (a, b) { return a.episodeNum - b.episodeNum; });
                seasons.push({ season: parseInt(keys[si], 10), episodes: list });
            }
            cb(null, { seasons: seasons, info: info });
        });
    };

    ApiClient.prototype.getShortEpg = function (streamId, limit, cb) {
        this._api('get_short_epg', { stream_id: streamId, limit: limit || 4 }, function (err, data) {
            if (err) { cb(err); return; }
            cb(null, normEpgListings(data));
        });
    };

    ApiClient.prototype.getFullEpg = function (streamId, cb) {
        this._api('get_simple_data_table', { stream_id: streamId }, function (err, data) {
            if (err) { cb(err); return; }
            cb(null, normEpgListings(data));
        });
    };

    function upath(p) { return '/' + p + '/' + encodeURIComponent(this.username) + '/' + encodeURIComponent(this.password) + '/'; }

    ApiClient.prototype.getLiveUrls = function (item) {
        var base = this.host + upath.call(this, 'live') + item.id;
        return [base + '.m3u8', base + '.ts'];
    };
    ApiClient.prototype.getMovieUrl = function (item) {
        return this.host + upath.call(this, 'movie') + item.id + '.' + (item.ext || 'mp4');
    };
    ApiClient.prototype.getEpisodeUrl = function (ep) {
        return this.host + upath.call(this, 'series') + ep.id + '.' + (ep.ext || 'mp4');
    };

    /* ================================================================== *
     *  PARSER M3U
     * ================================================================== */
    function splitExtInf(line) {
        var s = line.substr(line.indexOf(':') + 1);
        var inQuote = false, comma = -1, i, ch;
        for (i = 0; i < s.length; i++) {
            ch = s.charAt(i);
            if (ch === '"') { inQuote = !inQuote; }
            else if (ch === ',' && !inQuote) { comma = i; break; }
        }
        var head = comma >= 0 ? s.substring(0, comma) : s;
        var title = comma >= 0 ? s.substring(comma + 1) : '';
        var attrs = {}, re = /([a-zA-Z0-9_-]+)="([^"]*)"/g, m;
        while ((m = re.exec(head))) { attrs[m[1].toLowerCase()] = U.decodeEntities(m[2]); }
        attrs.title = U.cleanText(title);
        return attrs;
    }

    function parseM3uText(text) {
        var lines = String(text || '').split(/\r?\n/);
        var entries = [], cur = null, i, line, url, name;
        for (i = 0; i < lines.length; i++) {
            line = U.trim(lines[i]);
            if (!line) { continue; }
            if (line.indexOf('#EXTINF') === 0) {
                cur = splitExtInf(line);
                cur.group = cur['group-title'] || '';
                cur.logo = cur['tvg-logo'] || '';
                cur.tvgId = cur['tvg-id'] || '';
                cur.tvgName = cur['tvg-name'] || '';
                continue;
            }
            if (line.charAt(0) === '#') {
                if (cur && line.indexOf('#EXTGRP:') === 0) { cur.group = U.trim(line.substr(8)); }
                continue;
            }
            if (cur) {
                cur.url = line;
                entries.push(cur);
                cur = null;
            } else {
                url = line;
                if (!/^https?:\/\//i.test(url)) { continue; }
                name = url.split('?')[0].split('/').pop() || url;
                entries.push({ title: U.cleanText(decodeURIComponent(name)), group: '', logo: '', tvgId: '', tvgName: '', url: url });
            }
        }
        return entries;
    }

    function classifyUrl(url) {
        var lower = String(url || '').toLowerCase();
        var path = lower.split('?')[0];
        if (path.indexOf('/series/') !== -1) { return 'series'; }
        if (path.indexOf('/movie/') !== -1 || path.indexOf('/movies/') !== -1) { return 'movie'; }
        if (path.indexOf('/live/') !== -1) { return 'live'; }
        if (/\.(mp4|mkv|avi|mov|webm|m4v|flv|wmv|mpg|mpeg)$/.test(path)) { return 'movie'; }
        return 'live';
    }

    function urlExt(url) {
        var p = String(url || '').split('?')[0];
        var m = p.match(/\.([a-zA-Z0-9]{2,5})$/);
        return m ? m[1].toLowerCase() : 'mp4';
    }

    function uniqueId(base, used) {
        var id = base, n = 2;
        while (used[id]) { id = base + '_' + n; n++; }
        used[id] = true;
        return id;
    }

    function cleanSeriesName(s) {
        return U.trim(String(s || '').replace(/[\._]+/g, ' ').replace(/\s*[-–—:|]+\s*$/, '').replace(/\s{2,}/g, ' '));
    }
    function cleanEpTitle(s) {
        return U.trim(String(s || '').replace(/[\._]+/g, ' ').replace(/^\s*[-–—:|]+\s*/, '').replace(/\s{2,}/g, ' '));
    }

    function parseSeriesEntry(title) {
        var t = String(title || ''), m;
        var pats = [
            /\bS(\d{1,2})\s*[\.\-_ ]?\s*E(\d{1,3})\b/i,
            /\b(\d{1,2})x(\d{1,3})\b/i,
            /\b(?:stagione|season|serie)\s*(\d{1,2})\s*(?:[-–]|\s)?\s*(?:episodio|ep|e|puntata)\.?\s*(\d{1,3})\b/i
        ];
        for (var i = 0; i < pats.length; i++) {
            m = t.match(pats[i]);
            if (m) {
                var before = t.substring(0, m.index);
                var after = t.substring(m.index + m[0].length);
                return {
                    show: cleanSeriesName(before) || cleanSeriesName(after) || 'Serie TV',
                    season: parseInt(m[1], 10) || 1,
                    ep: parseInt(m[2], 10) || 1,
                    epTitle: cleanEpTitle(after) || ''
                };
            }
        }
        return null;
    }

    function buildM3uData(entries) {
        var data = {
            cats: { live: [], movies: [], series: [] },
            live: [], movies: [], series: []
        };
        var catIndex = { live: {}, movies: {}, series: {} };
        var usedIds = {};
        var seriesByShow = {}, seriesOrder = [];
        var i, e, kind, title, group, catId, url, ext, item, logo, hash, parsed, show, entry, seasonObj;

        function catFor(kindKey, groupName) {
            var name = groupName || 'Senza categoria';
            if (!catIndex[kindKey][name]) {
                var id = 'c_' + kindKey + '_' + U.hashStr(name);
                catIndex[kindKey][name] = { id: id, name: name };
                data.cats[kindKey].push(catIndex[kindKey][name]);
            }
            return catIndex[kindKey][name].id;
        }

        for (i = 0; i < entries.length; i++) {
            e = entries[i];
            if (!e || !e.url) { continue; }
            url = U.trim(e.url);
            title = e.title || e.tvgName || 'Senza titolo';
            group = e.group || '';
            /* voci-intestazione (--- example ---, ==== example ====) e relativi gruppi-indice */
            if (isIndexCategoryName(U.cleanText(title))) { continue; }
            if (group && isIndexCategoryName(U.cleanText(group))) { continue; }
            logo = e.logo || '';
            kind = classifyUrl(url);
            ext = urlExt(url);
            hash = U.hashStr(url);

            if (kind === 'live') {
                item = {
                    id: uniqueId('l' + hash, usedIds),
                    name: title, icon: logo, categoryId: catFor('live', group),
                    epgId: e.tvgId || '', num: data.live.length + 1,
                    url: url, ext: 'ts'
                };
                data.live.push(item);
            } else if (kind === 'movie') {
                item = {
                    id: uniqueId('m' + hash, usedIds),
                    name: title, icon: logo, categoryId: catFor('movies', group),
                    rating: '', year: extractYear(title), ext: ext, url: url
                };
                data.movies.push(item);
            } else {
                parsed = parseSeriesEntry(title);
                if (parsed) {
                    show = parsed.show;
                } else {
                    show = title; parsed = { season: 1, ep: 1, epTitle: '' };
                }
                var skey = show.toLowerCase();
                if (!seriesByShow[skey]) {
                    entry = {
                        id: uniqueId('s' + U.hashStr(skey), usedIds),
                        name: show, icon: logo, categoryId: catFor('series', group),
                        plot: '', cast: '', director: '', genre: '', year: extractYear(show),
                        rating: '', backdrop: logo, trailer: '', runtime: '',
                        _seasonMap: {}
                    };
                    seriesByShow[skey] = entry;
                    seriesOrder.push(entry);
                }
                show = seriesByShow[skey];
                if (!show.icon && logo) { show.icon = logo; show.backdrop = logo; }
                seasonObj = show._seasonMap[parsed.season];
                if (!seasonObj) { seasonObj = show._seasonMap[parsed.season] = []; }
                seasonObj.push({
                    id: uniqueId('e' + hash, usedIds),
                    season: parsed.season, episodeNum: parsed.ep, title: parsed.epTitle || ('Episodio ' + parsed.ep),
                    ext: ext, plot: '', durationText: '', durationSec: 0, image: '', rating: '', airDate: '',
                    url: url
                });
            }
        }

        /* finalizza serie: stagioni ordinate ed episodi ordinati */
        for (i = 0; i < seriesOrder.length; i++) {
            show = seriesOrder[i];
            var sKeys = Object.keys(show._seasonMap);
            sKeys.sort(function (a, b) { return Number(a) - Number(b); });
            show.seasons = [];
            for (var k = 0; k < sKeys.length; k++) {
                var eps = show._seasonMap[sKeys[k]];
                eps.sort(function (a, b) { return a.episodeNum - b.episodeNum; });
                show.seasons.push({ season: parseInt(sKeys[k], 10), episodes: eps });
            }
            delete show._seasonMap;
            data.series.push(show);
        }
        return data;
    }

    /* ripulisce dati M3U gia' in cache (anche di versioni precedenti dell'app)
       da categorie-indice e voci-intestazione decorative */
    function sanitizeM3uData(data) {
        if (!data) { return data; }
        var kinds = ['live', 'movies', 'series'], ki, key, hidden, cats, list, out, i, c, it, cid;
        if (!data.cats) { data.cats = { live: [], movies: [], series: [] }; }
        for (ki = 0; ki < kinds.length; ki++) {
            key = kinds[ki];
            hidden = {};
            cats = data.cats[key] || [];
            out = [];
            for (i = 0; i < cats.length; i++) {
                c = cats[i];
                if (!c) { continue; }
                if (isIndexCategoryName(c.name || '')) { hidden[String(c.id)] = true; continue; }
                out.push(c);
            }
            data.cats[key] = out;
            list = data[key] || [];
            out = [];
            for (i = 0; i < list.length; i++) {
                it = list[i];
                if (!it) { continue; }
                cid = it.categoryId === undefined || it.categoryId === null ? '' : String(it.categoryId);
                if ((cid && hidden[cid]) || isIndexCategoryName(it.name || '')) { continue; }
                out.push(it);
            }
            data[key] = out;
        }
        return data;
    }

    /* Riconosce un link M3U generato da Xtream Codes (get.php?username=...&password=...)
       e restituisce host/credenziali per usare il client Xtream completo. */
    function parseXtreamM3uLink(url) {
        var raw = U.trim(url || '').replace(/&amp;/gi, '&');
        var m = raw.match(/^(https?):\/\/([^\/?#]+)([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i);
        if (!m) { return null; }
        var path = m[3] || '';
        if (!/^(?:\/.*)?\/get\.php\/?$/i.test(path)) { return null; }
        var query = m[4] || '', parts = query.split('&'), params = {}, i, part, eq, key, val;
        for (i = 0; i < parts.length; i++) {
            part = parts[i];
            if (!part) { continue; }
            eq = part.indexOf('=');
            key = (eq >= 0 ? part.substring(0, eq) : part).toLowerCase();
            val = eq >= 0 ? part.substring(eq + 1) : '';
            try { params[key] = decodeURIComponent(val.replace(/\+/g, ' ')); } catch (e) { params[key] = val; }
        }
        var username = U.trim(params.username || ''), password = params.password || '';
        if (!username || !password) { return null; }
        var prefix = path.replace(/\/?get\.php\/?$/i, '');
        if (prefix === '/') { prefix = ''; }
        return {
            host: m[1].toLowerCase() + '://' + m[2] + prefix,
            username: username,
            password: password
        };
    }

    /* ================================================================== *
     *  CLIENT M3U
     * ================================================================== */
    function M3uClient(profile) {
        this.kind = 'm3u';
        this.profile = profile;
        this.url = U.trim(profile.url || '');
        this.data = null;
        this.userInfo = null;
        this.serverInfo = null;
    }

    M3uClient.prototype._load = function (cb) {
        var self = this;
        if (this.data) { cb(null); return; }
        var pid = this.profile && this.profile.id;
        var cached = pid ? STV.Store.getPlaylist(pid) : null;
        if (cached && cached.v === 1 && cached.live && cached.movies && cached.series && cached.cats) {
            this.data = sanitizeM3uData(cached);
            cb(null);
            return;
        }
        if (!/^https?:\/\//i.test(this.url)) { cb(new Error('URL playlist non valido')); return; }
        xhrText(this.url, 90000, function (err, text) {
            if (err) { cb(err); return; }
            if (!text || text.indexOf('#EXTINF') === -1) {
                cb(new Error('Playlist M3U non valida o vuota'));
                return;
            }
            var entries = parseM3uText(text);
            if (!entries.length) { cb(new Error('Nessun canale trovato nella playlist')); return; }
            var data = sanitizeM3uData(buildM3uData(entries));
            data.v = 1;
            self.data = data;
            if (self.profile && self.profile.id) {
                try { STV.Store.savePlaylist(self.profile.id, data); } catch (e) { /* quota: resta in memoria */ }
            }
            cb(null);
        });
    };

    M3uClient.prototype.auth = function (cb) {
        var self = this;
        this._load(function (err) {
            if (err) { cb(err); return; }
            var d = self.data;
            self.userInfo = {
                auth: 1, status: 'Active', username: (self.profile.name || 'Playlist M3U'),
                max_connections: '', active_cons: '',
                _counts: { live: d.live.length, movies: d.movies.length, series: d.series.length }
            };
            self.serverInfo = {};
            cb(null, { userInfo: self.userInfo, serverInfo: self.serverInfo });
        });
    };

    M3uClient.prototype.getCategories = function (kind, cb) {
        var self = this;
        this._load(function (err) {
            if (err) { cb(err); return; }
            var key = kind === 'movies' ? 'movies' : kind === 'series' ? 'series' : 'live';
            var src = self.data.cats[key], out = [], i;
            for (i = 0; i < src.length; i++) {
                if (!isIndexCategoryName(src[i].name || '')) { out.push(src[i]); }
            }
            cb(null, out);
        });
    };

    M3uClient.prototype.getStreams = function (kind, catId, cb) {
        var self = this;
        this._load(function (err) {
            if (err) { cb(err); return; }
            var key = kind === 'movies' ? 'movies' : kind === 'series' ? 'series' : 'live';
            var src = self.data ? (self.data[key] || []) : [], out = [], i, it;
            if (catId !== null && catId !== undefined && catId !== '') {
                for (i = 0; i < src.length; i++) {
                    it = src[i];
                    if (it && String(it.categoryId) === String(catId) && !isIndexCategoryName(it.name || '')) { out.push(it); }
                }
            } else {
                for (i = 0; i < src.length; i++) {
                    it = src[i];
                    if (it && !isIndexCategoryName(it.name || '')) { out.push(it); }
                }
            }
            cb(null, out);
        });
    };

    M3uClient.prototype._find = function (kind, id) {
        var key = kind === 'movies' ? 'movies' : kind === 'series' ? 'series' : 'live';
        var src = this.data ? this.data[key] : [], i;
        for (i = 0; i < src.length; i++) { if (src[i].id === id) { return src[i]; } }
        return null;
    };

    M3uClient.prototype.getMovieInfo = function (id, cb) {
        var self = this;
        this._load(function (err) {
            if (err) { cb(err); return; }
            var m = self._find('movies', id);
            if (!m) { cb(new Error('Film non trovato')); return; }
            cb(null, {
                id: m.id, title: m.name, originalTitle: '', poster: m.icon, backdrop: m.icon,
                plot: 'Nessuna descrizione disponibile per le playlist M3U.', cast: '', director: '', genre: '',
                year: m.year || '', releaseDate: '', durationSec: 0, durationText: '', rating: m.rating || '',
                country: '', trailer: '', age: '', ext: m.ext || 'mp4', url: m.url
            });
        });
    };

    M3uClient.prototype.getSeriesInfo = function (id, cb) {
        var self = this;
        this._load(function (err) {
            if (err) { cb(err); return; }
            var s = self._find('series', id);
            if (!s) { cb(new Error('Serie non trovata')); return; }
            cb(null, { seasons: s.seasons || [], info: {} });
        });
    };

    M3uClient.prototype.getShortEpg = function (streamId, limit, cb) { cb(null, []); };
    M3uClient.prototype.getFullEpg = function (streamId, cb) { cb(null, []); };

    function m3uLiveCandidates(url) {
        /* Come srcLive di KoolTV: la Diretta si chiede sempre in HLS
           (.m3u8), qualunque sia il percorso dell'URL M3U. */
        var u = String(url || '');
        var taglio = u.search(/[?#]/);
        var base = taglio >= 0 ? u.slice(0, taglio) : u;
        var coda = taglio >= 0 ? u.slice(taglio) : '';
        if (/\.ts$/i.test(base)) {
            return [base.replace(/\.ts$/i, '.m3u8') + coda, u];
        }
        return [u];
    }

    M3uClient.prototype.getLiveUrls = function (item) { return m3uLiveCandidates(item.url); };
    M3uClient.prototype.getMovieUrl = function (item) { return item.url; };
    M3uClient.prototype.getEpisodeUrl = function (ep) { return ep.url; };

    /* ================================================================== *
     *  FACTORY
     * ================================================================== */
    STV.Api = {
        createClient: function (profile) {
            if (profile && profile.type === 'm3u') { return new M3uClient(profile); }
            return new ApiClient(profile);
        },
        parseM3uText: parseM3uText,
        buildM3uData: buildM3uData,
        sanitizeM3uData: sanitizeM3uData,
        parseXtreamM3uLink: parseXtreamM3uLink,
        isIndexCategoryName: isIndexCategoryName,
        xhrText: xhrText,
        xhrJson: xhrJson
    };

})(window);
