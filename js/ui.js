/* Stream TV - ui.js : toast, splash, loading, modali, thumbnail con fallback */
(function (window, document) {
    'use strict';
    var STV = window.STV;
    var U = STV.Util, Icons = STV.Icons, Focus = STV.Focus;
    var esc = U.escapeHtml;

    var SKIP_WORDS = { 'hd': 1, 'fhd': 1, 'uhd': 1, 'sd': 1, '4k': 1, '8k': 1, 'hevc': 1, 'h264': 1, 'h265': 1, 'full': 1, 'it': 1, 'en': 1, 'multi': 1, 'sub': 1, 'ita': 1, 'eng': 1, 'the': 1, 'of': 1, 'a': 1, 'il': 1, 'la': 1, 'lo': 1, 'di': 1, 'da': 1 };

    var UI = {
        /* ---------------- TOAST ---------------- */
        _toastTimer: null,
        toast: function (msg, ms) {
            var t = document.getElementById('layer-toast');
            if (!t) { return; }
            t.innerHTML = '<div class="toast-box">' + esc(msg) + '</div>';
            t.classList.remove('hidden');
            if (this._toastTimer) { clearTimeout(this._toastTimer); }
            this._toastTimer = setTimeout(function () {
                t.classList.add('hidden');
                UI._toastTimer = null;
            }, ms || 2600);
        },

        /* ---------------- SPLASH ---------------- */
        splash: {
            show: function (text) {
                var l = document.getElementById('layer-splash');
                if (!l) { return; }
                var textHtml = text === '' ? '' : '<div class="splash-text">' + esc(text || 'Caricamento...') + '</div>';
                l.innerHTML = '<div class="splash-inner">' +
                    '<div class="brand-mark"><img class="brand-icon" src="icon.png" alt="Stream TV"></div>' +
                    '<div class="brand-name">Stream<span>TV</span></div>' +
                    textHtml +
                    '<div class="spinner"></div></div>';
                l.classList.remove('hidden');
            },
            hide: function () {
                var l = document.getElementById('layer-splash');
                if (l) { l.classList.add('hidden'); l.innerHTML = ''; }
            }
        },

        /* ---------------- LOADING (contenuto) ---------------- */
        loading: {
            _n: 0,
            show: function (text) {
                var l = document.getElementById('layer-loading');
                if (!l) { return; }
                this._n++;
                l.innerHTML = '<div class="loading-box"><div class="spinner"></div>' + (text ? '<div class="loading-text">' + esc(text) + '</div>' : '') + '</div>';
                l.classList.remove('hidden');
            },
            hide: function (force) {
                var l = document.getElementById('layer-loading');
                if (!l) { return; }
                this._n = force ? 0 : Math.max(0, this._n - 1);
                if (this._n === 0) { l.classList.add('hidden'); l.innerHTML = ''; }
            }
        },

        /* ---------------- MODALE ---------------- */
        _modal: null,
        open: function (opts) {
            opts = opts || {};
            this.close(true);
            var layer = document.getElementById('layer-modal');
            if (!layer) { return; }
            var btns = opts.buttons || [];
            var html = '<div class="modal-backdrop"><div class="modal-box ' + (opts.className || '') + '">' +
                (opts.title ? '<div class="modal-title">' + esc(opts.title) + '</div>' : '') +
                '<div class="modal-body">' + (opts.html || '') + '</div>';
            if (btns.length) {
                html += '<div class="modal-actions">';
                for (var i = 0; i < btns.length; i++) {
                    var b = btns[i];
                    html += '<button type="button" class="btn modal-btn ' + (b.primary ? 'btn-primary ' : '') + (b.danger ? 'btn-danger ' : '') + 'focusable" data-idx="' + i + '">' +
                        (b.icon ? Icons.get(b.icon) : '') + '<span>' + esc(b.label) + '</span></button>';
                }
                html += '</div>';
            }
            html += '</div></div>';
            layer.innerHTML = html;
            layer.classList.remove('hidden');
            var box = layer.querySelector('.modal-box');
            this._modal = { opts: opts, box: box, layer: layer };
            var self = this;
            box.addEventListener('click', function (e) {
                var btn = U.closest(e.target, '.modal-btn');
                if (!btn) { return; }
                var def = btns[parseInt(btn.getAttribute('data-idx'), 10)];
                if (def && def.onClick) { def.onClick(box, self); }
            });
            Focus.pushRoot(box, function () { if (opts.dismissible !== false) { self.close(); } });
            if (opts.onMount) { try { opts.onMount(box, this); } catch (e) { if (window.console) { console.error(e); } } }
            var target = (opts.focusSelector && box.querySelector(opts.focusSelector)) || box.querySelector('.focusable');
            if (target) { Focus.set(target, true); } else { Focus.focusFirst(); }
        },
        close: function (silent) {
            var m = this._modal;
            if (!m) { return; }
            this._modal = null;
            if (silent) {
                var roots = Focus.roots;
                if (roots.length > 1 && roots[roots.length - 1].el === m.box) { roots.pop(); }
            } else {
                Focus.popRoot();
            }
            m.layer.classList.add('hidden');
            m.layer.innerHTML = '';
            if (m.opts.onClose) { try { m.opts.onClose(); } catch (e) { if (window.console) { console.error(e); } } }
        },
        confirm: function (opts) {
            var self = this;
            opts = opts || {};
            var cancelBtn = { label: opts.cancelText || 'Annulla', onClick: function () { self.close(); } };
            var okBtn = {
                label: opts.okText || 'Conferma', primary: true, danger: !!opts.danger,
                onClick: function (box, modal) {
                    var cb = opts.onOk;
                    modal.close();
                    if (cb) { cb(); }
                }
            };
            this.open({
                title: opts.title || 'Conferma',
                html: '<div class="modal-msg">' + esc(opts.message || '') + '</div>',
                buttons: opts.okFirst ? [okBtn, cancelBtn] : [cancelBtn, okBtn],
                onClose: opts.onClose
            });
        },
        alert: function (opts) {
            var self = this;
            opts = typeof opts === 'string' ? { message: opts } : (opts || {});
            this.open({
                title: opts.title || 'Avviso',
                html: '<div class="modal-msg">' + (opts.html || esc(opts.message || '')) + '</div>',
                buttons: [{ label: opts.okText || 'OK', primary: true, onClick: function () { self.close(); } }]
            });
        },

        /* ---------------- THUMB / POSTER ---------------- */
        initials: function (name) {
            var s = String(name || '').replace(/[\[\]\(\)\|]/g, ' ').replace(/[^\w\s\u00c0-\u024f]/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
            if (!s) { return 'TV'; }
            var parts = s.split(' '), picked = [], i, w;
            for (i = 0; i < parts.length && picked.length < 2; i++) {
                w = parts[i];
                if (w.length > 1 && SKIP_WORDS[w.toLowerCase()]) { continue; }
                picked.push(w);
            }
            if (!picked.length) { picked = parts.slice(0, 2); }
            if (picked.length === 1) { return picked[0].substr(0, 2).toUpperCase(); }
            return (picked[0].charAt(0) + picked[1].charAt(0)).toUpperCase();
        },
        gradClass: function (name) {
            var h = parseInt(U.hashStr(name || 'x'), 36) % 8;
            return 'g' + h;
        },
        /* opts: {icon, name, cls, fallbackIcon, badgeHtml} */
        thumb: function (opts) {
            opts = opts || {};
            var name = opts.name || '';
            var g = this.gradClass(name);
            var cls = 'thumb ' + (opts.cls || 'thumb-16x9') + ' ' + g + (opts.icon ? '' : ' no-img');
            var html = '<div class="' + cls + '">';
            if (opts.icon) {
                if (STV.Compat && STV.Compat.noObjectFit) {
                    /* WebKit Tizen 2.3 non gestisce object-fit: logo/immagine come sfondo */
                    var bgUrl = String(opts.icon).replace(/'/g, '%27').replace(/"/g, '%22');
                    html += '<div class="thumb-img' + (opts.fit === 'contain' ? ' thumb-img-contain' : '') +
                        '" style="background-image:url(\'' + esc(bgUrl) + '\')"></div>';
                } else {
                    html += '<img src="' + esc(opts.icon) + '" alt="" onerror="STV.UI.imgErr(this)">';
                }
            }
            html += '<div class="thumb-fallback"><span class="thumb-initials">' + esc(this.initials(name)) + '</span>' +
                '<span class="thumb-ico">' + Icons.get(opts.fallbackIcon || 'tv') + '</span></div>';
            if (opts.badgeHtml) { html += opts.badgeHtml; }
            html += '</div>';
            return html;
        },
        imgErr: function (img) {
            img.onerror = null;
            var t = img.parentNode;
            if (t && t.classList) { t.classList.add('img-failed'); }
            img.style.display = 'none';
        },
        empty: function (icon, title, text) {
            return '<div class="empty"><div class="empty-ico">' + Icons.get(icon || 'info') + '</div>' +
                '<div class="empty-title">' + esc(title || '') + '</div>' +
                (text ? '<div class="empty-text">' + esc(text) + '</div>' : '') + '</div>';
        },
        spinner: function (text) {
            return '<div class="inline-loading"><div class="spinner"></div>' + (text ? '<span>' + esc(text) + '</span>' : '') + '</div>';
        }
    };

    STV.UI = UI;
})(window, document);
