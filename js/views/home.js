/* Stream TV - views/home.js : schermata principale (Live TV / Film / Serie TV) */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus;
    var esc = U.escapeHtml;

    var CARDS = [
        { route: 'live', cls: 'hc-live', icon: 'liveTv', title: 'Live TV', sub: 'Canali in diretta' },
        { route: 'movies', cls: 'hc-movies', icon: 'playBox', title: 'Film', sub: 'Video on demand' },
        { route: 'series', cls: 'hc-series', icon: 'stack', title: 'Serie TV', sub: 'Stagioni ed episodi' }
    ];

    function HomeView() {
        this.el = document.createElement('div');
        this.el.className = 'view home-view view-hidden';
        this.activeNav = 'home';
        this.built = false;
        var self = this;
        this._onClick = function (e) { self.onClick(e); };
    }
    var HP = HomeView.prototype;

    HP.build = function () {
        var h = '<div class="home-wrap"><div class="home-cards">', i, c;
        for (i = 0; i < CARDS.length; i++) {
            c = CARDS[i];
            h += '<div class="home-card focusable ' + c.cls + '" role="button" data-route="' + c.route + '">' +
                '<div class="hc-ico">' + Icons.get(c.icon) + '</div>' +
                '<div class="hc-title">' + esc(c.title) + '</div>' +
                '<div class="hc-sub">' + esc(c.sub) + '</div>' +
                '</div>';
        }
        h += '</div></div>';
        this.el.innerHTML = h;
        this.el.addEventListener('click', this._onClick);
        this.cards = this.el.querySelectorAll('.home-card');
        this.built = true;
    };

    HP.onClick = function (e) {
        var r = U.closest(e.target, '[data-route]');
        if (r && this.el.contains(r)) {
            STV.Router.go(r.getAttribute('data-route'));
        }
    };

    HP.defaultFocus = function () {
        return this.cards && this.cards.length ? this.cards[0] : null;
    };

    HP.onShow = function () {
        if (!this.built) { this.build(); }
    };

    STV.Views = STV.Views || {};
    STV.Views.home = function () { return new HomeView(); };

})(window, document);
