/* Stream TV - catalog-grid.js : griglia 5 card per riga, rendering incrementale, preferiti, info EPG Live */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus, Data = STV.Data, Store = STV.Store, UI = STV.UI;
    var esc = U.escapeHtml;
    var CP = STV.CatalogView.prototype;

    /* ---------------- CARD ---------------- */
    CP.cardHtml = function (item, idx) {
        var cfg = this.cfg, kind = this.kind;
        var fav = Store.isFav(kind, item.id);
        var badge = '';
        if (kind !== 'live' && item.rating) {
            badge += '<span class="thumb-rating">' + Icons.get('starFill') + '<span>' + esc(item.rating) + '</span></span>';
        }
        badge += '<span class="thumb-fav' + (fav ? ' on' : '') + '">' + Icons.get('starFill') + '</span>';
        var thumb = UI.thumb({
            icon: item.icon || '', name: item.name || '', cls: cfg.thumb,
            fallbackIcon: cfg.fallback, badgeHtml: badge, fit: kind === 'live' ? 'contain' : 'cover'
        });
        return '<div class="card card-' + kind + ' focusable" data-idx="' + idx + '" data-longpress="fav">' +
            '<div class="card-inner">' + thumb +
            (kind === 'live' ? '' : '<div class="card-name">' + esc(item.name || '') + '</div>') +
            '</div></div>';
    };

    CP.appendChunk = function () {
        if (this.rendered >= this.items.length) { return; }
        var chunk = this.rendered === 0 ? 40 : 24;
        var end = Math.min(this.items.length, this.rendered + chunk), html = '', i;
        for (i = this.rendered; i < end; i++) { html += this.cardHtml(this.items[i], i); }
        this.$('grid').insertAdjacentHTML('beforeend', html);
        this.rendered = end;
    };

    /* ---------------- INTERAZIONE ---------------- */
    CP.onCardClick = function (card) {
        var idx = parseInt(card.getAttribute('data-idx'), 10);
        var item = this.items[idx];
        if (!item) { return; }
        if (this.kind === 'live') {
            STV.Player.playLive(this.items, idx, this.currentCatName());
            return;
        }
        STV.Router.go(this.kind === 'movies' ? 'movie' : 'seriesdetail', {
            id: item.id, item: item, categoryName: this.currentCatName(),
            list: this.kind === 'movies' ? this.items : null,
            index: this.kind === 'movies' ? idx : -1
        });
    };

    CP.onCardFocus = function (card) {
        var idx = parseInt(card.getAttribute('data-idx'), 10);
        if (isNaN(idx)) { return; }
        if (idx >= this.rendered - 8 && this.rendered < this.items.length) { this.appendChunk(); }
        if (this.kind === 'live') { this.updateLiveInfo(this.items[idx]); }
    };

    /* ---------------- PREFERITI ---------------- */
    CP.toggleFav = function (item, idx) {
        var now = Store.toggleFav(this.kind, item);
        UI.toast(now ? 'Aggiunto ai preferiti' : 'Rimosso dai preferiti');
        this.refreshFavBadge();
        if (this.activeCat === '__fav') {
            ++this.catToken;
            this.items = Store.getFavs(this.kind);
            this.rendered = 0;
            this.$('grid').innerHTML = '';
            this.$('wrap').scrollTop = 0;
            if (this.$('count')) { this.$('count').innerHTML = this.items.length + ' ' + this.cfg.unit; }
            if (this.kind === 'live' && this.$('liveInfo')) {
                this.$('liveInfo').classList.add('hidden');
                this.$('liveInfo').innerHTML = '';
            }
            if (!this.items.length) {
                this.setState(UI.empty('star', 'Nessun preferito', this.cfg.favEmpty));
                return;
            }
            this.setState('');
            this.appendChunk();
            var cards = this.$('grid').querySelectorAll('.card');
            if (!cards.length) { return; }
            var next = cards[Math.min(idx, cards.length - 1)];
            Focus.set(next, true);
            return;
        }
        var card = this.$('grid').querySelector('.card[data-idx="' + idx + '"]');
        if (card) {
            var b = card.querySelector('.thumb-fav');
            if (b) { b.classList.toggle('on', now); }
        }
    };

    /* ---------------- STRISCIA INFO EPG (Live) ---------------- */
    CP.updateLiveInfo = function (ch) {
        var self = this, box = this.$('liveInfo');
        if (!box) { return; }
        if (this.infoTimer) { clearTimeout(this.infoTimer); this.infoTimer = null; }
        var token = ++this.infoToken;
        if (!ch) { box.classList.add('hidden'); box.innerHTML = ''; return; }
        box.classList.remove('hidden');
        var logo = '';
        if (ch.icon) {
            if (STV.Compat && STV.Compat.noObjectFit) {
                var bgUrl = String(ch.icon).replace(/'/g, '%27').replace(/"/g, '%22');
                logo = '<span class="li-logo-img li-logo-bg" style="background-image:url(\'' + esc(bgUrl) + '\')"></span>';
            } else {
                logo = '<img class="li-logo-img" src="' + esc(ch.icon) + '" alt="" onerror="STV.UI.imgErr(this)">';
            }
        }
        box.innerHTML = '<div class="li-logo ' + UI.gradClass(ch.name || '') + (ch.icon ? ' has-logo' : '') + '">' +
                '<span class="li-logo-init">' + esc(UI.initials(ch.name || '')) + '</span>' + logo + '</div>' +
            '<div class="li-main"><div class="li-name">' + esc(ch.name || '') + '</div>' +
            '<div class="li-epg"><span class="li-noepg">Guida TV in caricamento...</span></div></div>';
        this.infoTimer = setTimeout(function () {
            self.infoTimer = null;
            Data.getEpgShort(ch.id, 2, function (err, list) {
                if (token !== self.infoToken) { return; }
                var epgEl = box.querySelector('.li-epg');
                if (!epgEl) { return; }
                if (err || !list || !list.length) {
                    var msg = (Data.client && Data.client.kind === 'm3u') ?
                        'Guida TV non disponibile per playlist M3U' : 'Guida TV non disponibile per questo canale';
                    epgEl.innerHTML = '<span class="li-noepg">' + esc(msg) + '</span>';
                    return;
                }
                var nn = Data.nowNext(list), html = '';
                if (nn.now) {
                    var p = nn.now;
                    var pct = (p.endTs > p.startTs) ? U.clamp((Date.now() - p.startTs) / (p.endTs - p.startTs), 0, 1) * 100 : 0;
                    var st = p.startTs ? U.formatClock(new Date(p.startTs)) : '';
                    var en = p.endTs ? U.formatClock(new Date(p.endTs)) : '';
                    html += '<div class="li-now"><span class="li-badge">IN ONDA</span>' +
                        '<span class="li-time">' + st + (en ? ' – ' + en : '') + '</span>' +
                        '<span class="li-now-title">' + esc(p.title) + '</span></div>' +
                        '<div class="li-bar"><div style="width:' + pct.toFixed(1) + '%"></div></div>';
                }
                if (nn.next) {
                    html += '<div class="li-next"><span class="li-next-lbl">A SEGUIRE</span>' +
                        (nn.next.startTs ? '<span class="li-time">' + U.formatClock(new Date(nn.next.startTs)) + '</span>' : '') +
                        '<span class="li-next-title">' + esc(nn.next.title) + '</span></div>';
                }
                if (!html) { html = '<span class="li-noepg">Nessun programma in corso</span>'; }
                epgEl.innerHTML = html;
            });
        }, 200);
    };

})(window, document);
