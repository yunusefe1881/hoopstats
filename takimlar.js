/* Takımlar sayfası: TBF İstanbul programında U10-U18 maçı olan kulüpler.
   Veri data/teams.json'dan gelir (scripts/update_teams.py); app.js yükler, 'hoop:kulupler' ile haber verir. */
(function () {
    'use strict';
    var YASLAR = ['U10', 'U11', 'U12', 'U14', 'U16', 'U18'];
    var durum = { q: '', yas: '', cins: '' };
    var donus = null; // takım profilinden geri gelince kalınan yer
    var $ = function (id) { return document.getElementById(id); };
    var esc = puanEsc;

    function ara(ad) { return normalizeText(ad).replace(/[^A-Z0-9]+/g, ' '); }
    function uyar(t, alan) {
        if (!t[alan]) return false;
        if ((durum.yas || durum.cins) && !Object.keys(t[alan]).some(function (k) {
            return (!durum.yas || k.slice(0, 3) === durum.yas) && (!durum.cins || k[3] === durum.cins);
        })) return false;
        return !durum.q || t._ara.indexOf(durum.q) !== -1;
    }
    function serit(kat, c) {
        var var_ = YASLAR.filter(function (y) { return (y + c) in kat; });
        if (!var_.length) return '';
        return '<span class="tk-serit"><span class="tk-cins">' + (c === 'E' ? 'Erkek' : 'Kız') + '</span>' + YASLAR.map(function (y) {
            var acik = (y + c) in kat;
            var secili = acik && durum.yas === y && (!durum.cins || durum.cins === c);
            return '<i' + (acik ? ' class="' + (secili ? 'var sec' : 'var') + '"' : '') + '>' + (acik ? '<span class="tk-gizli">U</span>' + y.slice(1) + ' ' : '') + '</i>';
        }).join('') + '</span>';
    }
    function satir(t, alan) {
        return '<li><button type="button" class="tk-kulup" data-takim="' + esc(t.ad) + '">' +
            (t.logo ? '<img class="hm-logo" src="' + esc(t.logo) + '" width="44" height="44" alt="" loading="lazy" decoding="async">'
                    : '<span class="hm-logo hm-logo-harf" aria-hidden="true">' + esc(t.ad.charAt(0)) + '</span>') +
            '<span class="tk-bilgi"><b>' + esc(t.ad) + '</b>' + serit(t[alan], 'E') + serit(t[alan], 'K') + '</span></button></li>';
    }
    function harf(ad) { var h = ad.charAt(0); return /\d/.test(h) ? '0-9' : h; }

    function ciz() {
        if (!KULUPLER) return;
        var bu = KULUPLER.takimlar.filter(function (t) { return uyar(t, 'bu'); });
        var once = KULUPLER.takimlar.filter(function (t) { return !t.bu && uyar(t, 'once'); });
        var harfler = [], html = '';
        bu.forEach(function (t) {
            var h = harf(t.ad);
            if (harfler[harfler.length - 1] !== h) {
                html += (harfler.length ? '</ul></section>' : '') + '<section class="tk-harf" id="tk-h' + harfler.length + '"><h3>' + h + '</h3><ul>';
                harfler.push(h);
            }
            html += satir(t, 'bu');
        });
        if (harfler.length) html += '</ul></section>';
        if (once.length) {
            html += '<section class="tk-once" id="tk-once"><h3>Geçen sezon oynayanlar</h3><p>' + sezonYaz(KULUPLER.onceki) +
                ' sezonunda maçı vardı, bu sezon henüz U10-U18 maçı görünmüyor. Program yayımlandıkça yukarıdaki listeye geçerler.</p><ul>' +
                once.map(function (t) { return satir(t, 'once'); }).join('') + '</ul></section>';
        }
        if (!html) {
            html = '<div class="hm-bos"><b>Bu aramaya uyan kulüp yok</b><p>Kulübün kısa adını dene ya da yaş ve cinsiyet seçimini kaldır.</p>' +
                '<button type="button" class="hm-btn" data-tk-sifirla>Hepsini göster</button></div>';
        }
        $('tkListe').innerHTML = html;
        $('tkHarfler').innerHTML = harfler.length < 4 ? '' : harfler.map(function (h, i) {
            return '<button type="button" data-tk-harf="tk-h' + i + '" aria-label="' + h + ' harfine git">' + h + '</button>';
        }).join('');
        $('tkSayi').textContent = 'Bu sezon ' + bu.length + ' kulüp' + (once.length ? ', ayrıca geçen sezondan ' + once.length : '');
        document.querySelectorAll('#takimlar [data-tk-yas]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tkYas === durum.yas); });
        document.querySelectorAll('#takimlar [data-tk-cins]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tkCins === durum.cins); });
    }
    function sezonYaz(s) { return s.replace(/-(\d\d)(\d\d)$/, '-$2'); }

    $('takimlar').addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        var d = b.dataset;
        if ('tkYas' in d) { durum.yas = durum.yas === d.tkYas ? '' : d.tkYas; ciz(); }
        else if ('tkCins' in d) { durum.cins = durum.cins === d.tkCins ? '' : d.tkCins; ciz(); }
        else if (d.tkHarf) $(d.tkHarf).scrollIntoView({ block: 'start' });
        else if ('tkSifirla' in d) { durum = { q: '', yas: '', cins: '' }; $('tkAra').value = ''; ciz(); $('tkAra').focus(); }
        else if ('tkYenile' in d) yukleKulupler();
        else if (d.takim) donus = { y: window.scrollY, ad: d.takim };
    }, true); // home.js'in data-takim dinleyicisi sayfayı değiştirmeden önce konumu al
    $('tkAra').addEventListener('input', function () { durum.q = ara(this.value.trim()).trim(); ciz(); });

    function geldi(d) {
        if (d.hata) {
            $('tkListe').innerHTML = '<div class="hm-bos"><b>Takım listesine ulaşamadık</b><p>İnternet bağlantını kontrol edip yeniden dene.</p><button type="button" class="hm-btn" data-tk-yenile>Yeniden dene</button></div>';
            return;
        }
        KULUPLER.takimlar.forEach(function (t) { t._ara = ara(t.ad) + '|' + t.yazim.map(ara).join('|'); });
        KULUPLER.takimlar.sort(function (a, b) { return a.ad.localeCompare(b.ad, 'tr', { numeric: true }); });
        $('tkAlt').textContent = 'TBF İstanbul’un maç programında U10’dan U18’e takımı olan kulüpler. ' + sezonYaz(KULUPLER.sezon) + ' sezonu, son güncelleme ' +
            KULUPLER.guncelleme.split('-').reverse().join('.') + '.';
        ciz();
    }
    document.addEventListener('hoop:kulupler', function (e) { geldi(e.detail); });
    if (_sonHaber.kulupler) geldi(_sonHaber.kulupler);
    document.addEventListener('hoop:gorunum', function (e) {
        if (e.detail.ad === 'takimlar' && donus) {
            window.scrollTo({ top: donus.y, behavior: 'instant' });
            var b = [].filter.call(document.querySelectorAll('#tkListe [data-takim]'), function (x) { return x.dataset.takim === donus.ad; })[0];
            if (b) b.focus({ preventScroll: true });
        }
        if (e.detail.ad !== 'takim') donus = null;
    });
})();
