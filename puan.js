/* Puan Durumu sayfası: solda ligin grup haritası, sağda seçili grubun tablosu.
   Veriyi app.js yükler (STANDINGS, MACLAR) ve 'hoop:*' olaylarıyla haber verir; görünüm home.css'te. */
(function () {
    'use strict';
    var KAYIT = 'hoopstats_puan_v1';
    var durum = { lig: null, grup: null, sirala: 'sira', acik: null };
    var $ = function (id) { return document.getElementById(id); };
    var esc = puanEsc;

    // ---------- yardımcılar ----------
    function ondalik(v) { return v.toFixed(1).replace('.', ','); }
    function ikon(ad) { return '<svg class="ik" aria-hidden="true"><use href="#ik-' + ad + '"/></svg>'; }
    function logo(ad, kendi) {
        var url = kendi || takimLogoBul(ad);
        return url ? '<img class="hm-logo" src="' + esc(url) + '" width="40" height="40" alt="" loading="lazy" decoding="async">'
                   : '<span class="hm-logo hm-logo-harf" aria-hidden="true">' + esc(String(ad).trim().charAt(0)) + '</span>';
    }
    function tarihYaz(iso) { return String(iso || '').split('-').reverse().join('.'); }
    function eskiMi(lig) { return !!lig.sezon && lig.sezon !== puanSonSezon(); }
    function ligAdi(tier) { var h = tier.match(/^U\d+([A-C])$/); return h ? h[1] + ' Ligi' : 'Lig'; }
    function kisaAd(g) {
        var s = g.sub.replace(/^(ASYA|AVRUPA)\s+/, '');
        if (!s) return 'Tek grup';
        return s.length < 3 ? s : s.charAt(0) + s.slice(1).toLocaleLowerCase('tr');
    }
    function uzunAd(g) {
        var k = kisaAd(g), kita = g.kontinent && g.sub !== g.kontinent ? (g.kontinent === 'ASYA' ? 'Asya ' : 'Avrupa ') : '';
        if (!g.sub) return '';
        if (/^\d+$/.test(k)) return kita + k + '. grup';
        return kita + k + (/etabı$/.test(k) ? '' : ' grubu');
    }
    function baslik(tier, g) { var u = uzunAd(g); return ligAdi(tier) + (u ? ', ' + u.charAt(0).toLocaleLowerCase('tr').replace(/^[a-z]$/, function (c) { return /^[A-Z] /.test(u) || g.kontinent ? c.toLocaleUpperCase('tr') : c; }) + u.slice(1) : ''); }

    function tamBaslik(lig, x) { return (lig.etiket + ' ' + baslik(x.tier, x.g)).replace(/ Lig(?=,|$)/, ' Ligi'); }

    // Ligin gruplarını tek listede, haritadaki sırasıyla verir
    function gruplar(lig) {
        var o = [];
        puanBuildTiers(lig).forEach(function (t) {
            ['', 'ASYA', 'AVRUPA'].forEach(function (k) {
                t.gruplar.forEach(function (g) {
                    if ((g.kontinent || '') === k) o.push({ tier: t.tier, g: g, veri: g.veri, id: g.veri.grup, takimlar: g.veri.takimlar || [] });
                });
            });
        });
        return o;
    }
    // Kulüp ve (A)/(B) harfi aynıysa aynı takım; harfsiz ad kulübün bütün takımlarıdır
    function tamAyni(a, b) {
        var x = takimKanon(a), y = takimKanon(b), p = kulupBul(a), q = kulupBul(b);
        if (p && q) return p === q && (!y.grp || x.grp === y.grp);
        return x.n === y.n && x.grp === y.grp && (x.n ? Object.keys(x.toks).every(function (t) { return y.toks[t]; }) : a === b);
    }
    function favorideMi(ad) { return favoriList().some(function (f) { return tamAyni(ad, f); }); }
    // Tablodaki takımın bu yaş, cinsiyet ve ligdeki yaklaşan maçları
    function maclari(lig, sec, adlar) {
        var e = lig.etiket.split(' '), kat = e[0] + (e[1] === 'Erkekler' ? 'E' : 'K'), harf = (sec.tier.match(/[A-C]$/) || [''])[0];
        var d = new Date(), simdi = bugunISO() + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        if (eskiMi(lig)) return [];
        return MACLAR.filter(function (m) {
            return m.kat.indexOf(kat + harf) === 0 && m.tarih + m.saat >= simdi &&
                adlar.some(function (ad) { return tamAyni(m.a, ad) || tamAyni(m.b, ad); });
        }).sort(function (a, b) { return (a.tarih + a.saat).localeCompare(b.tarih + b.saat); });
    }
    function gunYaz(m) { return m.tarih === bugunISO() ? 'Bugün' : m.td.replace(/\s\d{4}$/, '') + ' ' + m.gun; }

    // ---------- seçim ----------
    function seciliLig() { return ligBulId(durum.lig); }
    function sakla() { try { localStorage.setItem(KAYIT, JSON.stringify({ e: seciliLig().etiket, g: durum.grup })); } catch (e) {} }
    function ligSec(id, grup) {
        var lig = ligBulId(id); if (!lig) return;
        var l = gruplar(lig);
        durum.lig = id; durum.acik = null; durum.sirala = 'sira';
        durum.grup = (l.filter(function (x) { return x.id === grup; })[0] || l[0] || {}).id || null;
        sakla(); ciz();
    }
    function grupSec(id) { durum.grup = id; durum.acik = null; durum.sirala = 'sira'; sakla(); ciz(); }
    window.selectLig = function (id) { if (id !== durum.lig) ligSec(id); };

    function baslat() {
        var ligler = (STANDINGS && STANDINGS.ligler) || [];
        if (!ligler.length) { bos('Henüz puan tablosu yok', 'Lig başlayınca tablolar burada görünür.'); return; }
        if (seciliLig()) { ciz(); return; }
        var k = {}; try { k = JSON.parse(localStorage.getItem(KAYIT)) || {}; } catch (e) {}
        var yeni = puanSonSezon();
        var lig = ligler.filter(function (l) { return l.etiket === k.e; })[0] || ligler.filter(function (l) { return l.sezon === yeni; })[0] || ligler[0];
        ligSec(lig.leagueId, k.g);
    }
    function bos(b, p, dugme) {
        $('pdGovde').hidden = true;
        $('pdBos').innerHTML = '<div class="hm-bos"><b>' + b + '</b><p>' + p + '</p>' + (dugme || '') + '</div>';
    }

    // ---------- çizim ----------
    function ciz() {
        var lig = seciliLig(); if (!lig) return;
        var e = lig.etiket.split(' '), l = gruplar(lig);
        $('pdBos').innerHTML = ''; $('pdGovde').hidden = false;
        document.querySelectorAll('[data-pd-yas]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.pdYas === e[0]); });
        document.querySelectorAll('[data-pd-cins]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.pdCins === e[1]); });
        $('pdAlt').textContent = (lig.sezon ? sezonKisa(lig.sezon) + ' sezonu. ' : '') + 'Tablo tarihi ' + tarihYaz(lig.guncelleme || STANDINGS.guncelleme) + '.';
        $('pdUyari').hidden = !eskiMi(lig);
        $('pdUyari').textContent = 'Bunlar geçen sezonun tabloları. TBF ' + lig.etiket + ' için ' + sezonKisa(puanSonSezon()) + ' tablosunu yayımlayınca burada yenisi görünecek.';
        favorileriCiz();
        var sec = l.filter(function (x) { return x.id === durum.grup; })[0] || l[0];
        if (!sec) { bos('Bu ligde henüz tablo yok', 'Başka bir yaş grubu seç.'); return; }
        haritaCiz(l, sec); tabloCiz(lig, l, sec); maclarCiz(lig, sec);
    }

    function haritaCiz(l, sec) {
        var tierler = l.map(function (x) { return x.tier; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
        $('pdSekme').innerHTML = tierler.length < 2 ? '' : tierler.map(function (t) {
            return '<button type="button" data-pd-tier="' + t + '" aria-pressed="' + (t === sec.tier) + '">' + ligAdi(t) + '</button>';
        }).join('');
        $('pdHarita').innerHTML = tierler.map(function (t) {
            var bu = l.filter(function (x) { return x.tier === t; });
            return '<div class="pd-lig' + (t === sec.tier ? ' secili' : '') + '"><h3>' + ligAdi(t) + '</h3>' + ['', 'ASYA', 'AVRUPA'].map(function (k) {
                var g = bu.filter(function (x) { return (x.g.kontinent || '') === k; });
                if (!g.length) return '';
                return '<div class="pd-kume">' + (k ? '<span class="pd-kita">' + (k === 'ASYA' ? 'Asya' : 'Avrupa') + '</span>' : '') + '<div class="pd-kutular">' + g.map(function (x) {
                    var fav = x.takimlar.some(function (tk) { return favorideMi(tk.takim); }), ad = kisaAd(x.g);
                    return '<button type="button" class="' + (ad.length > 2 ? 'genis' : '') + '" data-pd-grup="' + esc(x.id) + '" aria-pressed="' + (x === sec) + '" aria-label="' +
                        esc(baslik(x.tier, x.g)) + (fav ? ', favori takımın burada' : '') + '">' + esc(k && x.g.sub === k ? 'Tek grup' : ad) + (fav ? '<i class="pd-isaret"></i>' : '') + '</button>';
                }).join('') + '</div></div>';
            }).join('') + '</div>';
        }).join('');
        document.querySelectorAll('#pdHarita .secili [aria-pressed="true"]').forEach(function (b) { // telefonda şerit yana kayar
            var s = b.parentNode; s.scrollLeft = b.offsetLeft - (s.clientWidth - b.offsetWidth) / 2;
        });
    }

    var SIRALA = {
        sira: function (a, b) { return a.sira - b.sira; },
        av: function (a, b) { return b.av - a.av; },
        at: function (a, b) { return (b.o ? b.a / b.o : -1) - (a.o ? a.a / a.o : -1); },
        ye: function (a, b) { return (a.o ? a.y / a.o : 999) - (b.o ? b.y / b.o : 999); }
    };
    function tabloCiz(lig, l, sec) {
        var i = l.indexOf(sec), t = sec.takimlar.slice().sort(function (a, b) { return SIRALA[durum.sirala](a, b) || a.sira - b.sira; });
        $('pdBaslik').textContent = tamBaslik(lig, sec);
        $('pdBilgi').textContent = t.length + ' takım' + (sec.veri.hafta ? ', ' + sec.veri.hafta + '. hafta' : '');
        [[-1, 'pdOnceki', 'Önceki'], [1, 'pdSonraki', 'Sonraki']].forEach(function (y) {
            var h = l[i + y[0]], b = $(y[1]);
            b.disabled = !h; b.dataset.pdGrup = h ? h.id : '';
            b.setAttribute('aria-label', y[2] + ' grup' + (h ? ': ' + baslik(h.tier, h.g) : ''));
        });
        // Attığı ve yediği sayı bütün satırlarda aynı eksende
        var oy = t.filter(function (x) { return x.o; }), v = [];
        oy.forEach(function (x) { v.push(x.a / x.o, x.y / x.o); });
        var en = Math.min.apply(null, v) - 3, cok = Math.max.apply(null, v) + 3;
        var yer = function (d) { return ((d - en) / (cok - en) * 100).toFixed(1); };
        function grafik(x) {
            if (!x.o) return '<span class="pd-yok">Henüz maç yapmadı</span>';
            var at = x.a / x.o, ye = x.y / x.o, s = Math.min(yer(at), yer(ye)), g = Math.abs(yer(at) - yer(ye));
            return '<span class="pd-graf" role="img" aria-label="Maç başına ' + ondalik(at) + ' attı, ' + ondalik(ye) + ' yedi">' +
                '<i class="pd-ara' + (at < ye ? ' eksi' : '') + '" style="left:' + s + '%;width:' + g.toFixed(1) + '%"></i>' +
                '<i class="pd-ye" style="left:' + yer(ye) + '%"></i><i class="pd-at" style="left:' + yer(at) + '%"></i></span>';
        }
        function bas(k, ad, sinif) {
            var ac = durum.sirala === k;
            return '<th scope="col" class="' + sinif + '" aria-sort="' + (ac ? (k === 'sira' || k === 'ye' ? 'ascending' : 'descending') : 'none') + '"><button type="button" data-pd-sirala="' + k + '" title="' + ad + ' sütununa göre sırala">' + ad + '</button></th>';
        }
        var at = durum.sirala;
        $('pdTablo').innerHTML = '<caption class="tk-gizli">' + esc(tamBaslik(lig, sec)) + ' puan tablosu</caption><thead><tr>' +
            '<th scope="col" class="pd-s"><span class="tk-gizli">Sıra</span></th><th scope="col" class="pd-t">Takım</th>' +
            '<th scope="col" class="pd-g"><span class="pd-lejant">Maç başına <button type="button" data-pd-sirala="at" aria-pressed="' + (at === 'at') + '" title="En çok atana göre sırala"><i class="pd-at"></i>attığı</button> <button type="button" data-pd-sirala="ye" aria-pressed="' + (at === 'ye') + '" title="En az yiyene göre sırala"><i class="pd-ye"></i>yediği</button></span></th>' +
            '<th scope="col" class="pd-o"><abbr title="Oynadığı maç">O</abbr></th><th scope="col"><abbr title="Galibiyet">G</abbr></th><th scope="col"><abbr title="Mağlubiyet">M</abbr></th>' +
            bas('av', 'Fark', 'pd-f') + bas('sira', 'Puan', 'pd-p') + '</tr></thead><tbody>' + t.map(function (x) {
                var acik = durum.acik === x.takim, lider = x.sira === 1 && x.o, fav = favorideMi(x.takim), g = grafik(x);
                return '<tr class="pd-satir' + (lider ? ' lider' : '') + (acik ? ' acik' : '') + '" data-pd-takim="' + esc(x.takim) + '">' +
                    '<td class="pd-s">' + x.sira + '</td><th scope="row" class="pd-t"><button type="button" aria-expanded="' + acik + '">' + logo(x.takim, x.logo) +
                    '<span><b>' + esc(x.takim) + (fav ? '<svg class="ik pd-yildiz" role="img" aria-label="Favorin"><use href="#ik-yildiz"/></svg>' : '') + '</b></span></button><span class="pd-mobil" aria-hidden="true">' + g + '</span></th>' +
                    '<td class="pd-g">' + g + '</td><td class="pd-o">' + x.o + '</td><td>' + x.g + '</td><td>' + x.m + '</td>' +
                    '<td class="pd-f">' + (x.av > 0 ? '+' : x.av < 0 ? '−' : '') + Math.abs(x.av) + '</td><td class="pd-p">' + x.puan + '</td></tr>' + (acik ? detay(lig, sec, x) : '');
            }).join('') + '</tbody>';
    }
    function detay(lig, sec, x) {
        var m = maclari(lig, sec, [x.takim])[0], fav = favoriVar(x.takim);
        return '<tr class="pd-detay"><td colspan="8"><div><dl>' + (x.o ?
            '<div><dt>Attığı, maç başına</dt><dd>' + ondalik(x.a / x.o) + '</dd></div><div><dt>Yediği, maç başına</dt><dd>' + ondalik(x.y / x.o) + '</dd></div>' +
            '<div><dt>Galibiyet</dt><dd>%' + Math.round(x.g / x.o * 100) + '</dd></div>' : '') + '<div><dt>Toplam sayı</dt><dd>' + x.a + '-' + x.y + ' (' + (x.av > 0 ? '+' : x.av < 0 ? '−' : '') + Math.abs(x.av) + ')</dd></div></dl>' +
            (m ? '<button type="button" class="pd-mac" data-mac="' + MACLAR.indexOf(m) + '"><small>Sıradaki maç</small><b>' + esc(tamAyni(m.a, x.takim) ? m.b : m.a) + '</b><span>' + esc(gunYaz(m) + ' ' + m.saat) + ', ' + esc(m.salon) + '</span></button>'
               : '<p>' + (eskiMi(lig) ? 'Geçen sezonun tablosu, yaklaşan maç gösterilmiyor.' : 'Yayımlanan programda bu ligde maçı yok.') + '</p>') +
            '<div class="pd-eylem"><button type="button" class="hm-btn" data-pd-fav="' + esc(x.takim) + '" aria-pressed="' + fav + '">' + ikon('yildiz') + (fav ? 'Favoriden çıkar' : 'Favoriye ekle') + '</button>' +
            '<button type="button" class="hm-btn" data-takim="' + esc(x.takim) + '">Takım sayfası</button></div></div></td></tr>';
    }
    function maclarCiz(lig, sec) {
        var adlar = sec.takimlar.map(function (t) { return t.takim; });
        var l = maclari(lig, sec, adlar).filter(function (m) { // iki takım da bu gruptaysa grubun maçıdır
            return [m.a, m.b].every(function (x) { return adlar.some(function (ad) { return tamAyni(x, ad); }); });
        });
        $('pdMaclar').hidden = !l.length;
        $('pdMacListe').innerHTML = l.slice(0, 8).map(function (m) {
            return '<li><button type="button" data-mac="' + MACLAR.indexOf(m) + '"><time>' + esc(gunYaz(m)) + ' <b>' + esc(m.saat) + '</b></time><span><b>' + esc(m.a) + '</b><b>' + esc(m.b) + '</b></span><small>' + esc(m.salon) + '</small></button></li>';
        }).join('');
    }

    // ---------- favoriler ve arama ----------
    function dolas(is) {
        ((STANDINGS && STANDINGS.ligler) || []).slice().sort(function (a, b) { return String(b.sezon || '').localeCompare(a.sezon || ''); }).forEach(function (lig) {
            gruplar(lig).forEach(function (x) { x.takimlar.forEach(function (t) { is(lig, x, t); }); });
        });
    }
    function gitDugme(lig, x, t) {
        return '<button type="button" data-pd-git="' + lig.leagueId + '" data-pd-git-grup="' + esc(x.id) + '" data-pd-git-takim="' + esc(t.takim) + '">' + logo(t.takim, t.logo) +
            '<span><b>' + esc(t.takim) + '</b><small>' + esc(tamBaslik(lig, x)) + (eskiMi(lig) ? ' (' + sezonKisa(lig.sezon) + ')' : '') + '</small></span><strong>' + t.sira + '.</strong></button>';
    }
    function favorileriCiz() {
        var l = [];
        if (favoriList().length) dolas(function (lig, x, t) { if (!eskiMi(lig) && favorideMi(t.takim)) l.push(gitDugme(lig, x, t)); });
        $('pdFav').hidden = !l.length;
        $('pdFavListe').innerHTML = l.slice(0, 12).join('');
    }
    function ara() {
        var q = normalizeText($('pdAra').value.trim()), l = [];
        $('pdSonuc').hidden = q.length < 2;
        if (q.length < 2) return;
        dolas(function (lig, x, t) { if (normalizeText(t.takim).indexOf(q) !== -1) l.push(gitDugme(lig, x, t)); });
        $('pdSonuc').innerHTML = l.length ? l.slice(0, 30).join('') + (l.length > 30 ? '<p>' + (l.length - 30) + ' sonuç daha var, aramayı daralt.</p>' : '')
            : '<p>Bu adla takım bulunamadı. Kulübün kısa adını dene, örneğin “Efes”.</p>';
    }
    function aramaKapat() { $('pdSonuc').hidden = true; }

    // ---------- olaylar ----------
    function satirAc(ad) {
        durum.acik = durum.acik === ad ? null : ad; ciz();
        odak('[data-pd-takim="' + CSS.escape(ad) + '"] button');
    }
    function odak(s) { var b = $('standings').querySelector(s); if (b) b.focus({ preventScroll: true }); }
    $('standings').addEventListener('click', function (e) {
        var b = e.target.closest('button'), d = b ? b.dataset : {}, l = seciliLig() && seciliLig().etiket.split(' ');
        if (d.pdYas || d.pdCins) {
            var et = (d.pdYas || l[0]) + ' ' + (d.pdCins || l[1]);
            var lig = STANDINGS.ligler.filter(function (x) { return x.etiket === et; })[0];
            if (lig) ligSec(lig.leagueId);
        } else if (d.pdTier) {
            grupSec(gruplar(seciliLig()).filter(function (x) { return x.tier === d.pdTier; })[0].id);
            odak('[data-pd-tier="' + d.pdTier + '"]');
        } else if (d.pdGrup) {
            var ok = b.id; grupSec(d.pdGrup);
            odak(ok ? '#' + ok : '[data-pd-grup="' + CSS.escape(d.pdGrup) + '"][aria-pressed="true"]');
        } else if (d.pdSirala) {
            durum.sirala = durum.sirala === d.pdSirala ? 'sira' : d.pdSirala; ciz();
            odak('[data-pd-sirala="' + d.pdSirala + '"]');
        } else if (d.pdFav) {
            favoriToggle(d.pdFav); odak('[data-pd-fav]');
        } else if (d.pdGit) {
            aramaKapat(); $('pdAra').value = '';
            ligSec(+d.pdGit, d.pdGitGrup); durum.acik = d.pdGitTakim; ciz();
            var s = $('pdTablo').querySelector('.acik');
            s.scrollIntoView({ block: 'center' }); s.querySelector('button').focus({ preventScroll: true });
        } else if ('pdYenile' in d) yukleTablolar();
        else { // satırın herhangi bir yerine dokunmak ayrıntıyı açar
            var tr = e.target.closest('.pd-satir'); if (tr) satirAc(tr.dataset.pdTakim);
        }
    });
    $('pdAra').addEventListener('input', ara);
    $('pdAra').addEventListener('focus', ara);
    $('pdAra').addEventListener('keydown', function (e) {
        if (e.key === 'Escape') aramaKapat();
        else if (e.key === 'Enter' || e.key === 'ArrowDown') { var b = $('pdSonuc').querySelector('button'); if (b && !$('pdSonuc').hidden) { e.preventDefault(); if (e.key === 'Enter') b.click(); else b.focus(); } }
    });
    $('pdSonuc').addEventListener('keydown', function (e) {
        var y = e.key === 'ArrowDown' ? 'nextElementSibling' : e.key === 'ArrowUp' ? 'previousElementSibling' : '';
        if (e.key === 'Escape') { $('pdAra').focus(); aramaKapat(); }
        if (y) { e.preventDefault(); (document.activeElement[y] || $('pdAra')).focus(); }
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.pd-ara-kutu')) aramaKapat(); });

    var isle = {
        tablolar: function (d) {
            if (d.hata) bos('Puan tablolarına ulaşamadık', 'İnternet bağlantını kontrol edip yeniden dene.', '<button type="button" class="hm-btn" data-pd-yenile>Yeniden dene</button>');
            else baslat();
        },
        kulupler: ciz, maclar: ciz, favoriler: ciz,
        gorunum: function (d) { if (d.ad === 'standings') ciz(); }
    };
    Object.keys(isle).forEach(function (ad) {
        document.addEventListener('hoop:' + ad, function (e) { isle[ad](e.detail); });
    });
    if (_sonHaber.tablolar) isle.tablolar(_sonHaber.tablolar);
})();
