/* Stream TV - store.js : profili, preferiti, cronologia di visione, visti, cache M3U */
(function (window) {
    'use strict';
    var STV = window.STV;
    var S = STV.Storage;
    var U = STV.Util;

    function load(key, def) { var v = S.get(key, def); return v === null || v === undefined ? def : v; }

    var Store = {
        /* ---------------- PROFILI ---------------- */
        getProfiles: function () {
            var list = load('profiles', []);
            return Object.prototype.toString.call(list) === '[object Array]' ? list : [];
        },
        getProfile: function (id) {
            var list = this.getProfiles(), i;
            for (i = 0; i < list.length; i++) { if (list[i].id === id) { return list[i]; } }
            return null;
        },
        getActiveProfile: function () {
            var id = load('active', null);
            var p = id ? this.getProfile(id) : null;
            if (!p) {
                var list = this.getProfiles();
                p = list.length ? list[0] : null;
                if (p) { S.set('active', p.id); }
            }
            return p;
        },
        setActive: function (id) { S.set('active', id); },
        saveProfile: function (profile) {
            var list = this.getProfiles(), i, found = false;
            if (!profile.id) { profile.id = U.uid('p'); }
            if (!profile.createdAt) { profile.createdAt = Date.now(); }
            for (i = 0; i < list.length; i++) {
                if (list[i].id === profile.id) { list[i] = profile; found = true; break; }
            }
            if (!found) {
                /* se esiste gia un profilo con stesso tipo e stessi dati, aggiornalo */
                for (i = 0; i < list.length; i++) {
                    if (sameAccount(list[i], profile)) {
                        profile.id = list[i].id;
                        profile.createdAt = list[i].createdAt || Date.now();
                        list[i] = profile;
                        found = true;
                        break;
                    }
                }
            }
            if (!found) { list.push(profile); }
            S.set('profiles', list);
            return profile;
        },
        removeProfile: function (id) {
            var list = this.getProfiles(), out = [], i;
            for (i = 0; i < list.length; i++) { if (list[i].id !== id) { out.push(list[i]); } }
            S.set('profiles', out);
            S.remove('m3u_' + id);
            if (load('active', null) === id) {
                if (out.length) { S.set('active', out[0].id); } else { S.remove('active'); }
            }
        },

        /* ---------------- PREFERITI ---------------- */
        _favs: function () { return load('favs', {}); },
        favKey: function (kind, id) { return kind + ':' + id; },
        isFav: function (kind, id) { return !!this._favs()[this.favKey(kind, id)]; },
        toggleFav: function (kind, item) {
            var favs = this._favs();
            var key = this.favKey(kind, item.id);
            var now;
            if (favs[key]) { delete favs[key]; now = false; }
            else {
                favs[key] = {
                    kind: kind, id: item.id, name: item.name || '', icon: item.icon || '',
                    categoryId: item.categoryId || '', epgId: item.epgId || '', num: item.num || 0,
                    year: item.year || '', ext: item.ext || '', url: item.url || '', addedAt: Date.now()
                };
                now = true;
            }
            S.set('favs', favs);
            STV.Events.emit('favs:changed', kind);
            return now;
        },
        clearFavs: function (kind) {
            var favs = this._favs(), k;
            if (kind) {
                for (k in favs) { if (favs.hasOwnProperty(k) && favs[k] && favs[k].kind === kind) { delete favs[k]; } }
            } else { favs = {}; }
            S.set('favs', favs);
            STV.Events.emit('favs:changed', kind || null);
        },
        getFavs: function (kind) {
            var favs = this._favs(), out = [], k;
            for (k in favs) {
                if (favs.hasOwnProperty(k) && favs[k] && favs[k].kind === kind) { out.push(favs[k]); }
            }
            out.sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
            return out;
        },

        /* ---------------- CRONOLOGIA DI VISIONE ---------------- */
        _resume: function () { return load('resume', {}); },
        resumeKey: function (kind, id) { return kind + ':' + id; },
        getResume: function (key) {
            var all = this._resume();
            return all[key] || null;
        },
        saveResume: function (entry) {
            if (!entry || !entry.key) { return; }
            var all = this._resume(), keys, i;
            entry.updated = Date.now();
            all[entry.key] = entry;
            keys = Object.keys(all);
            if (keys.length > 40) {
                keys.sort(function (a, b) { return (all[a].updated || 0) - (all[b].updated || 0); });
                for (i = 0; i < keys.length - 40; i++) { delete all[keys[i]]; }
            }
            S.set('resume', all);
            STV.Events.emit('resume:changed');
        },
        removeResume: function (key) {
            var all = this._resume();
            if (all[key]) {
                delete all[key];
                S.set('resume', all);
                STV.Events.emit('resume:changed');
            }
        },
        clearResume: function () {
            S.set('resume', {});
            STV.Events.emit('resume:changed');
        },
        listResume: function () {
            var all = this._resume(), out = [], k;
            for (k in all) { if (all.hasOwnProperty(k) && all[k]) { out.push(all[k]); } }
            out.sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
            return out;
        },

        /* ---------------- VISTI (film / episodi) ---------------- */
        _watched: function () { return load('watched', {}); },
        isWatched: function (key) { return !!this._watched()[key]; },
        markWatched: function (key) {
            var all = this._watched(), existed = !!all[key];
            all[key] = { updated: Date.now() };
            S.set('watched', all);
            if (!existed) { STV.Events.emit('resume:changed'); }
        },
        unmarkWatched: function (key) {
            var all = this._watched();
            if (all[key]) { delete all[key]; S.set('watched', all); STV.Events.emit('resume:changed'); }
        },
        clearWatched: function () { S.set('watched', {}); STV.Events.emit('resume:changed'); },
        countWatched: function () {
            var all = this._watched(), n = 0, k;
            for (k in all) { if (all.hasOwnProperty(k) && all[k]) { n++; } }
            return n;
        },

        /* ---------------- PARENTAL CONTROL / IMPOSTAZIONI ---------------- */
        getParental: function () {
            var p = load('parental', null);
            if (!p || typeof p !== 'object') { return { enabled: false, pin: '0000' }; }
            return {
                enabled: !!p.enabled,
                pin: (typeof p.pin === 'string' && /^\d{4}$/.test(p.pin)) ? p.pin : '0000'
            };
        },
        setParental: function (patch) {
            var cur = this.getParental(), next;
            patch = patch || {};
            next = {
                enabled: patch.enabled !== undefined ? !!patch.enabled : cur.enabled,
                pin: (typeof patch.pin === 'string' && /^\d{4}$/.test(patch.pin)) ? patch.pin : cur.pin
            };
            S.set('parental', next);
            STV.Events.emit('parental:changed', next);
            return next;
        },
        verifyParentalPin: function (pin) {
            return String(pin || '') === this.getParental().pin;
        },

        /* ---------------- CACHE PLAYLIST M3U ---------------- */
        savePlaylist: function (profileId, compact) {
            return S.set('m3u_' + profileId, compact);
        },
        getPlaylist: function (profileId) {
            return S.get('m3u_' + profileId, null);
        }
    };

    function sameAccount(a, b) {
        if (!a || !b || a.type !== b.type) { return false; }
        if (a.type === 'm3u') { return U.trim(a.url) === U.trim(b.url); }
        return U.normalizeHost(a.host) === U.normalizeHost(b.host) && a.username === b.username && a.password === b.password;
    }

    STV.Store = Store;
})(window);
