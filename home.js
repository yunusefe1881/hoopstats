/* HoopStats ana sayfası.
   Veriyi app.js yükler (MACLAR, STANDINGS, RESULTS) ve 'hoop:*' olaylarıyla haber verir;
   bu dosya yalnızca ana sayfayı, takım aramasını ve maç detayını çizer. */
(function () {
    'use strict';

    // Lig numarası -> sezon. Yeni sezonun numaraları standings_leagues.json'a eklenince buraya da ekle;
    // bilinmeyen numarada sezon yerine tablonun güncelleme tarihi yazılır.
    var SEZON = { 21409: '2025-26', 21410: '2025-26', 21411: '2025-26', 21412: '2025-26', 21413: '2025-26', 21414: '2025-26' };
    var EN_AZ_MAC = 5;
    var AY = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

    var METRIK = {
        hucum:   { ad: 'Hücum',      birim: 'sayı',       aciklama: 'Maç başına atılan sayı', deger: function (t) { return t.at; },  yaz: ondalik },
        savunma: { ad: 'Savunma',    birim: 'yenen sayı', aciklama: 'Maç başına yenen sayı, az olan önde', deger: function (t) { return t.ye; }, yaz: ondalik, azIyi: true },
        fark:    { ad: 'Sayı farkı', birim: 'fark',       aciklama: 'Maç başına ortalama sayı farkı', deger: function (t) { return t.at - t.ye; }, yaz: function (v) { return (v > 0 ? '+' : '') + ondalik(v); } },
        galibiyet: { ad: 'Galibiyet', birim: 'galibiyet', aciklama: 'Galibiyet yüzdesi, eşitlikte sayı farkı', deger: function (t) { return t.g / t.o; }, yaz: function (v) { return '%' + Math.round(v * 100); } }
    };

    var durum = { gun: null, saat: null, lig: null, metrik: 'hucum' };
    var $ = function (id) { return document.getElementById(id); };
    var esc = puanEsc;

    // ---------- yardımcılar ----------
    function ondalik(v) { return v.toFixed(1).replace('.', ','); }
    function ikon(ad) { return '<svg class="ik" aria-hidden="true"><use href="#ik-' + ad + '"/></svg>'; }
    function dakika(s) { var p = String(s).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
    function simdiDk() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
    function gectiMi(gun, saat) { return gun === bugunISO() && dakika(saat) < simdiDk(); }
    function tarih(iso) { var p = iso.split('-'); return new Date(+p[0], p[1] - 1, +p[2]); }
    function gunFarki(iso) { return Math.round((tarih(iso) - tarih(bugunISO())) / 864e5); }
    function kisaTarih(iso) { var p = iso.split('-'); return (+p[2]) + ' ' + AY[p[1] - 1]; }
    function gunAdi(m) { var f = gunFarki(m.tarih); return f === 0 ? 'Bugün' : f === 1 ? 'Yarın' : m.gun; }
    function kategori(kat) {
        var p = String(kat).match(/^(U\d+)([EK])([A-C])$/);
        if (p) return p[1] + (p[2] === 'E' ? ' Erkek ' : ' Kız ') + p[3];
        return String(kat).toLocaleLowerCase('tr').replace(/(^|\s)\S/g, function (h) { return h.toLocaleUpperCase('tr'); });
    }
    function logo(ad) {
        var url = takimLogoBul(ad);
        return url ? '<img class="hm-logo" src="' + esc(url) + '" width="40" height="40" alt="" loading="lazy" decoding="async">'
                   : '<span class="hm-logo hm-logo-harf" aria-hidden="true">' + esc(String(ad).trim().charAt(0)) + '</span>';
    }
    function gunMaclari() { return MACLAR.filter(function (m) { return m.tarih === durum.gun; }); }
    function saatler(maclar) {
        var o = {};
        maclar.forEach(function (m) { (o[m.saat] = o[m.saat] || []).push(m); });
        return Object.keys(o).sort().map(function (s) { return { saat: s, maclar: o[s] }; });
    }
    function gunListesi() {
        var b = bugunISO(), o = {};
        MACLAR.forEach(function (m) { if (m.tarih >= b) (o[m.tarih] = o[m.tarih] || []).push(m); });
        return Object.keys(o).sort().map(function (g) { return { gun: g, maclar: o[g] }; });
    }
    function siradakiSaat(maclar) {
        var s = saatler(maclar), k = s.filter(function (x) { return !gectiMi(durum.gun, x.saat); })[0] || s[s.length - 1];
        return k ? k.saat : null;
    }
    function kalan(gun, saat) {
        var f = gunFarki(gun);
        if (f === 1) return 'yarın';
        if (f > 1) return f + ' gün sonra';
        var d = dakika(saat) - simdiDk();
        if (d < 0) return 'başlama saati geçti';
        if (d === 0) return 'şimdi başlıyor';
        return (d >= 60 ? Math.floor(d / 60) + ' sa ' : '') + (d % 60 ? (d % 60) + ' dk ' : '') + 'sonra';
    }
    function bosDurum(baslik, metin, dugme) {
        return '<div class="hm-bos"><b>' + baslik + '</b><p>' + metin + '</p>' + (dugme || '') + '</div>';
    }

    // ---------- maç günü ----------
    function maclariCiz(hata) {
        var gunler = gunListesi();
        $('hmSalonBolum').hidden = !gunler.length;
        $('hmSaatNav').hidden = !gunler.length;
        if (!gunler.length) {
            $('hmGunler').innerHTML = '';
            $('hmYay').innerHTML = sahaBos();
            $('hmSaatBas').textContent = hata ? 'Program yüklenemedi' : 'Yeni program bekleniyor';
            $('hmMaclar').innerHTML = hata
                ? bosDurum('Maç programına ulaşamadık', 'İnternet bağlantını kontrol edip yeniden dene.', '<button type="button" class="hm-btn" data-yenile="maclar">Yeniden dene</button>')
                : bosDurum('Önümüzdeki günler için yayımlanmış maç yok', 'TBF İstanbul yeni haftayı yayımlayınca maçlar burada görünür.', '<button type="button" class="hm-btn" data-git="standings">Puan tablolarına bak</button>');
            return;
        }
        if (!gunler.some(function (g) { return g.gun === durum.gun; })) {
            // Bugünün bütün maçları başladıysa sıradaki maç gününden aç
            var ilk = gunler[0];
            var bitti = ilk.maclar.every(function (m) { return gectiMi(ilk.gun, m.saat); });
            durum.gun = (bitti && gunler[1] ? gunler[1] : ilk).gun;
            durum.saat = null;
        }
        $('hmGunler').innerHTML = gunler.slice(0, 7).map(function (g) {
            var m = g.maclar[0], f = gunFarki(g.gun);
            return '<button type="button" data-gun="' + g.gun + '" aria-pressed="' + (g.gun === durum.gun) + '">' +
                '<b>' + (f < 2 ? gunAdi(m) : esc(m.gun)) + '</b><span>' + kisaTarih(g.gun) + ', ' + g.maclar.length + ' maç</span></button>';
        }).join('');
        var secili = $('hmGunler').querySelector('[aria-pressed="true"]');
        $('hmGunler').scrollLeft = secili.offsetLeft - ($('hmGunler').clientWidth - secili.offsetWidth) / 2;
        gunuCiz(true);
    }

    function gunuCiz(canlandir) {
        var maclar = gunMaclari();
        if (!maclar.some(function (m) { return m.saat === durum.saat; })) durum.saat = siradakiSaat(maclar);
        yayiCiz(canlandir);
        saatiCiz();
        salonlariCiz(maclar);
    }

    // Şut grafiği: yay = günün saatleri, nokta = maç. Ölçüler kapsayıcı genişliğine göre hesaplanır.
    var YAY = {};
    function nokta(aci, r) { return [(YAY.cx + Math.cos(aci) * r).toFixed(1), (YAY.cy - Math.sin(aci) * r).toFixed(1)]; }
    function yayYolu(r, a1, a2) { var p = nokta(a1, r), q = nokta(a2, r); return 'M' + p + ' A' + r + ' ' + r + ' 0 0 1 ' + q; }

    function sahaCizgileri() {
        var y = YAY, k = y.key;
        return '<g class="saha-cizgi">' +
            '<path d="M' + (y.cx - y.R) + ' ' + y.H + ' V' + y.cy + ' ' + yayYolu(y.R, Math.PI, 0).slice(1).replace(/^[^A]*/, '') + ' V' + y.H + '"/>' +
            '<path class="saha-kesik" d="' + yayYolu(k / 2, Math.PI, 0).replace(/([\d.]+),([\d.]+)/g, function (_, a, b) { return a + ',' + (b - y.keyH).toFixed(1); }) + '"/>' +
            '</g><rect class="saha-boya" x="' + (y.cx - k / 2) + '" y="' + (y.cy - y.keyH) + '" width="' + k + '" height="' + (y.keyH + y.H - y.cy) + '"/>';
    }
    function yayOlcu() {
        var W = Math.max(300, $('hmYay').clientWidth || 640), dar = W < 520;
        var R = Math.min(W / 2 - (dar ? 34 : 46), 300);
        var alt = dar ? 26 : 40;
        YAY = { W: W, dar: dar, R: R, cx: W / 2, cy: R + (dar ? 26 : 34), H: R + (dar ? 26 : 34) + alt, key: dar ? 112 : 196, keyH: dar ? 50 : 104, d: dar ? 5.5 : 9 };
    }
    function sahaBos() {
        yayOlcu();
        return '<svg viewBox="0 0 ' + YAY.W + ' ' + YAY.H + '" aria-hidden="true">' + sahaCizgileri() + '</svg>';
    }

    function yayiCiz(canlandir) {
        yayOlcu();
        var y = YAY, s = saatler(gunMaclari());
        var ilk = dakika(s[0].saat), son = dakika(s[s.length - 1].saat);
        if (son - ilk < 120) { ilk -= 60; son += 60; }
        var pay = 0.13, enCok = Math.max.apply(null, s.map(function (x) { return x.maclar.length; }));
        var ic = y.keyH + (y.dar ? 18 : 34), dis = y.R - (y.dar ? 16 : 26);
        var adim = Math.min(y.d * 2 + 4, enCok > 1 ? (dis - ic) / (enCok - 1) : 99);
        function aci(dk) { return Math.PI - pay - (dk - ilk) / (son - ilk) * (Math.PI - 2 * pay); }
        var yarim = Math.min(0.16, 15 / (son - ilk) * (Math.PI - 2 * pay));
        var etiketAralik = y.dar ? 34 : 44, sonEtiket = -999;

        var dilimler = s.map(function (x, i) {
            var a = aci(dakika(x.saat)), secili = x.saat === durum.saat;
            var e = nokta(a, y.R + (y.dar ? 15 : 22));
            var yer = (Math.PI - a) * (y.R + 18), goster = secili || yer - sonEtiket >= etiketAralik;
            if (goster) sonEtiket = yer;
            var noktalar = x.maclar.map(function (m, j) {
                var p = nokta(a, dis - j * adim);
                return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + Math.min(y.d, adim / 2 + 2) + '" style="--i:' + (i * 2 + j) + '"/>';
            }).join('');
            var k1 = nokta(a + yarim, ic - 10), k2 = nokta(a + yarim, y.R + 32), k3 = nokta(a - yarim, y.R + 32), k4 = nokta(a - yarim, ic - 10);
            return '<g class="yay-saat' + (gectiMi(durum.gun, x.saat) ? ' gecti' : '') + '" role="radio" tabindex="' + (secili ? 0 : -1) + '" aria-checked="' + secili + '" aria-label="' + x.saat + ', ' + x.maclar.length + ' maç" data-saat="' + x.saat + '">' +
                '<path class="yay-alan" d="M' + k1 + ' L' + k2 + ' L' + k3 + ' L' + k4 + 'Z"/>' +
                '<line class="yay-isin" x1="' + nokta(a, ic - 8)[0] + '" y1="' + nokta(a, ic - 8)[1] + '" x2="' + nokta(a, y.R)[0] + '" y2="' + nokta(a, y.R)[1] + '"/>' +
                noktalar + (goster ? '<text x="' + e[0] + '" y="' + e[1] + '" dy=".35em">' + x.saat + '</text>' : '') + '</g>';
        }).join('');

        var sec = s.filter(function (x) { return x.saat === durum.saat; })[0];
        $('hmYay').innerHTML = '<svg class="' + (canlandir ? 'canlan' : '') + (y.dar ? ' dar' : '') + '" viewBox="0 0 ' + y.W + ' ' + y.H + '" role="radiogroup" aria-label="Başlama saati seç, her nokta bir maç">' +
            sahaCizgileri() + dilimler +
            '<g class="yay-merkez" aria-hidden="true"><text class="ym-saat" x="' + y.cx + '" y="' + (y.cy - y.keyH + (y.dar ? 34 : 66)) + '">' + sec.saat + '</text>' +
            '<text class="ym-mac" x="' + y.cx + '" y="' + (y.cy - y.keyH + (y.dar ? 51 : 92)) + '">' + sec.maclar.length + ' maç</text>' +
            '<text class="ym-kalan" x="' + y.cx + '" y="' + (y.cy - y.keyH + (y.dar ? 66 : 114)) + '">' + kalan(durum.gun, sec.saat) + '</text></g></svg>';
    }

    function macKarti(m) {
        return '<button type="button" class="hm-mac" data-mac="' + MACLAR.indexOf(m) + '">' +
            '<span class="hm-takim">' + logo(m.a) + '<b>' + esc(m.a) + '</b></span>' +
            '<span class="hm-takim">' + logo(m.b) + '<b>' + esc(m.b) + '</b></span>' +
            '<span class="hm-mac-alt"><i>' + esc(kategori(m.kat)) + '</i><span>' + ikon('konum') + esc(m.salon) + '</span></span></button>';
    }
    function saatiCiz() {
        var l = gunMaclari().filter(function (m) { return m.saat === durum.saat; }), s = saatler(gunMaclari());
        if (!l.length) return;
        $('hmSaatBas').innerHTML = esc(gunAdi(l[0])) + ' ' + durum.saat + ' <span>' + l.length + ' maç, ' + kalan(durum.gun, durum.saat) + '</span>';
        $('hmMaclar').innerHTML = l.map(macKarti).join('') +
            '<button type="button" class="hm-mac hm-mac-tum" data-gun-tum><b>Günün tamamı</b><span>' + gunMaclari().length + ' maçı takvimde aç</span></button>';
        var i = s.map(function (x) { return x.saat; }).indexOf(durum.saat);
        document.querySelector('[data-saat-adim="-1"]').disabled = i <= 0;
        document.querySelector('[data-saat-adim="1"]').disabled = i >= s.length - 1;
    }
    function saatSec(saat, odak) {
        durum.saat = saat;
        yayiCiz(false); saatiCiz();
        if (odak) { var g = $('hmYay').querySelector('[aria-checked="true"]'); if (g) g.focus(); }
    }
    function saatAdim(n, odak) {
        var s = saatler(gunMaclari()).map(function (x) { return x.saat; });
        var i = s.indexOf(durum.saat) + n;
        if (s[i]) saatSec(s[i], odak);
    }

    // Salon çizelgesi: satır = salon, yatay eksen = saat. Mobilde CSS ile sıralı listeye döner.
    function salonlariCiz(maclar) {
        var s = {}, dk = maclar.map(function (m) { return dakika(m.saat); });
        var ilk = Math.floor(Math.min.apply(null, dk) / 60) * 60, son = Math.max.apply(null, dk) + 90;
        son = Math.ceil(son / 60) * 60;
        maclar.forEach(function (m) { (s[m.salon] = s[m.salon] || []).push(m); });
        var yuzde = function (d) { return ((d - ilk) / (son - ilk) * 100).toFixed(2) + '%'; };
        var baslik = '';
        var adim = son - ilk > 480 ? 120 : 60;
        for (var t = ilk; t < son; t += adim) baslik += '<span style="left:' + yuzde(t) + '">' + String(t / 60).padStart(2, '0') + ':00</span>';
        var adlar = Object.keys(s).sort(function (a, b) { return s[b].length - s[a].length || a.localeCompare(b, 'tr'); });
        $('hmSalonAlt').textContent = gunAdi(maclar[0]) + ' ' + adlar.length + ' salonda ' + maclar.length + ' maç var. Maça dokun, takımları ve yol tarifini gör.';
        $('hmSalonlar').innerHTML = '<div class="hm-eksen" aria-hidden="true"><div>' + baslik + '</div></div>' + adlar.map(function (ad) {
            var serit = [];
            var l = s[ad].slice().sort(function (a, b) { return a.saat.localeCompare(b.saat); });
            var kutular = l.map(function (m) {
                var bas = dakika(m.saat), k = 0;
                while (serit[k] > bas) k++;
                var sonraki = l.filter(function (x) { return dakika(x.saat) > bas; })[0];
                var bit = Math.min(bas + 90, sonraki ? Math.max(dakika(sonraki.saat), bas + 60) : bas + 90);
                serit[k] = bit;
                return '<button type="button" class="hm-kutu' + (gectiMi(m.tarih, m.saat) ? ' gecti' : '') + '" style="left:' + yuzde(bas) + ';width:calc(' + ((bit - bas) / (son - ilk) * 100).toFixed(2) + '% - 4px);--k:' + k + '" data-mac="' + MACLAR.indexOf(m) + '" aria-label="' + esc(m.saat + ' ' + kategori(m.kat) + ', ' + m.a + ' - ' + m.b) + '"><b>' + m.saat + ' <i>' + esc(kategori(m.kat)) + '</i></b><span>' + esc(m.a + ' - ' + m.b) + '</span></button>';
            }).join('');
            return '<div class="hm-salon-satir"><h3>' + esc(ad) + '</h3><div class="hm-serit" style="--serit:' + serit.length + '">' + kutular + '</div></div>';
        }).join('');
    }

    // ---------- sonuçlar (yalnızca gerçek skor varsa görünür) ----------
    function sonuclariCiz() {
        var l = (typeof RESULTS !== 'undefined' && RESULTS || []).slice().sort(function (a, b) { return (b.tarih + b.saat).localeCompare(a.tarih + a.saat); }).slice(0, 6);
        $('hmSonucBolum').hidden = !l.length;
        $('hmSonuclar').innerHTML = l.map(function (r) {
            function satir(ad, sayi, kazandi) { return '<button type="button" class="hm-takim' + (kazandi ? ' kazandi' : '') + '" data-takim="' + esc(ad) + '">' + logo(ad) + '<b>' + esc(ad) + '</b><strong>' + sayi + '</strong></button>'; }
            return '<article class="hm-skor">' + satir(r.a, r.as, r.as > r.bs) + satir(r.b, r.bs, r.bs > r.as) +
                '<p>' + kisaTarih(r.tarih) + (lidEtiket(r.lid) ? ', ' + esc(lidEtiket(r.lid)) : '') + '</p></article>';
        }).join('');
    }

    // ---------- ligin zirvesi ----------
    function ligBul() { return STANDINGS.ligler.filter(function (l) { return l.leagueId === durum.lig; })[0]; }
    function ligTakimlari() {
        var out = [];
        ligBul().gruplar.forEach(function (g) {
            if (/F[İI]NAL/.test(g.grup)) return; // final etabı aynı takımları tekrarlar
            var p = puanParcaGrup(g.grup);
            g.takimlar.forEach(function (t) {
                if (t.o < EN_AZ_MAC || !t.y || !t.a) return;
                out.push({ ad: t.takim, logo: t.logo, grup: (p.tier + ' ' + p.sub).trim(), o: t.o, g: t.g, m: t.m, at: t.a / t.o, ye: t.y / t.o });
            });
        });
        return out;
    }
    function siraliTakimlar() {
        var k = METRIK[durum.metrik];
        return ligTakimlari().sort(function (a, b) {
            return (k.azIyi ? k.deger(a) - k.deger(b) : k.deger(b) - k.deger(a)) || (b.at - b.ye) - (a.at - a.ye);
        });
    }
    function tablolariCiz(hata) {
        var ligler = (STANDINGS && STANDINGS.ligler) || [];
        document.querySelector('[data-tum-tablo]').hidden = $('hmMetrik').hidden = !ligler.length;
        if (!ligler.length) {
            $('hmLigler').innerHTML = $('hmMetrik').innerHTML = $('hmHarita').innerHTML = '';
            document.querySelector('.hm-harita').hidden = true;
            $('hmLiderler').innerHTML = '<li class="hm-lider-bos">' + (hata
                ? bosDurum('Puan tabloları yüklenemedi', 'Bağlantını kontrol edip yeniden dene.', '<button type="button" class="hm-btn hm-btn-koyu" data-yenile="tablolar">Yeniden dene</button>')
                : bosDurum('Henüz puan tablosu yok', 'Lig başlayınca sıralamalar burada görünür.')) + '</li>';
            return;
        }
        document.querySelector('.hm-harita').hidden = false;
        if (!ligBul()) durum.lig = (ligler.filter(function (l) { return l.etiket === 'U12 Erkekler'; })[0] || ligler[0]).leagueId;
        $('hmLigler').innerHTML = ligler.map(function (l) {
            return '<button type="button" data-lig="' + l.leagueId + '" aria-pressed="' + (l.leagueId === durum.lig) + '">' + esc(l.etiket) + '</button>';
        }).join('');
        $('hmMetrik').innerHTML = Object.keys(METRIK).map(function (k) {
            return '<button type="button" data-metrik="' + k + '" aria-pressed="' + (k === durum.metrik) + '">' + METRIK[k].ad + '</button>';
        }).join('');
        var sezon = SEZON[durum.lig];
        $('hmZirveAlt').textContent = (sezon ? sezon + ' sezonu. ' : 'Güncelleme: ' + kisaTarih(STANDINGS.guncelleme) + '. ') +
            METRIK[durum.metrik].aciklama + '. En az ' + EN_AZ_MAC + ' maç yapan takımlar.';

        var l = siraliTakimlar(), k = METRIK[durum.metrik], ilk8 = l.slice(0, 8);
        if (!l.length) {
            $('hmLiderler').innerHTML = '<li class="hm-lider-bos">' + bosDurum('Sıralama için erken', 'Bu ligde henüz ' + EN_AZ_MAC + ' maç yapan takım yok.') + '</li>';
            document.querySelector('.hm-harita').hidden = true;
            return;
        }
        var enBuyuk = Math.max.apply(null, ilk8.map(function (t) { return Math.abs(k.deger(t)); })) || 1;
        $('hmLiderler').innerHTML = ilk8.map(function (t, i) {
            var v = k.deger(t);
            return '<li' + (i ? '' : ' class="bir"') + '><button type="button" data-takim="' + esc(t.ad) + '" data-nokta="' + i + '">' +
                '<span class="hm-sira">' + (i + 1) + '</span>' +
                (t.logo ? '<img class="hm-logo" src="' + esc(t.logo) + '" width="40" height="40" alt="" loading="lazy" decoding="async">' : '<span class="hm-logo hm-logo-harf" aria-hidden="true">' + esc(t.ad.charAt(0)) + '</span>') +
                '<span class="hm-lider-ad"><b>' + esc(t.ad) + '</b><small>' + esc(t.grup) + ', ' + t.g + 'G ' + t.m + 'M</small>' +
                '<span class="hm-cubuk"><i style="width:' + Math.max(2, Math.abs(v) / enBuyuk * 100).toFixed(1) + '%"></i></span></span>' +
                '<span class="hm-deger">' + k.yaz(v) + '<small>' + (i ? '' : k.birim) + '</small></span></button></li>';
        }).join('');
        haritaCiz(l);
    }

    var haritaNoktalari = [];
    function haritaCiz(l) {
        var kutu = $('hmHarita'), W = Math.max(280, kutu.clientWidth || 480), H = W < 420 ? 300 : 380;
        var sol = 34, ust = 12, sag = 12, alt = 34;
        function sinir(f) {
            var v = l.map(f), a = Math.min.apply(null, v), b = Math.max.apply(null, v);
            return [Math.floor((a - 1) / 10) * 10, Math.ceil((b + 1) / 10) * 10];
        }
        var sx = sinir(function (t) { return t.at; }), sy = sinir(function (t) { return t.ye; });
        var X = function (v) { return sol + (v - sx[0]) / (sx[1] - sx[0]) * (W - sol - sag); };
        var Y = function (v) { return ust + (v - sy[0]) / (sy[1] - sy[0]) * (H - ust - alt); };
        var izgara = '', v;
        for (v = sx[0]; v <= sx[1]; v += 10) izgara += '<line x1="' + X(v) + '" x2="' + X(v) + '" y1="' + ust + '" y2="' + (H - alt) + '"/><text x="' + X(v) + '" y="' + (H - alt + 16) + '" text-anchor="middle">' + v + '</text>';
        for (v = sy[0]; v <= sy[1]; v += 10) izgara += '<line x1="' + sol + '" x2="' + (W - sag) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (sol - 8) + '" y="' + Y(v) + '" dy=".35em" text-anchor="end">' + v + '</text>';
        haritaNoktalari = l.map(function (t, i) { return { t: t, x: X(t.at), y: Y(t.ye), i: i }; });
        var daire = haritaNoktalari.slice().reverse().map(function (n) {
            return '<circle data-i="' + n.i + '" class="' + (n.i < 8 ? 'one' : '') + '" cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + (n.i < 8 ? 6 : 4.5) + '"/>';
        }).join('');
        kutu.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + l.length + ' takımın maç başına attığı ve yediği sayı. Sıralamanın ilk 8 takımı vurgulu; değerler yandaki listede.">' +
            '<g class="hr-izgara">' + izgara + '</g><text class="hr-eksen" x="' + (W - sag) + '" y="' + (H - 3) + '" text-anchor="end">attığı sayı, maç başına</text>' +
            '<text class="hr-eksen" x="' + (sol + 6) + '" y="' + (ust + 12) + '">yediği sayı</text>' + daire + '<circle class="hr-secim" r="11" cx="-50" cy="-50"/></svg>';
        haritaSec(0);
    }
    function haritaSec(i) {
        var n = haritaNoktalari[i]; if (!n) return;
        var c = $('hmHarita').querySelector('.hr-secim');
        c.setAttribute('cx', n.x); c.setAttribute('cy', n.y);
        $('hmHaritaOku').innerHTML = '<button type="button" data-takim="' + esc(n.t.ad) + '"><b>' + esc(n.t.ad) + '</b><span>' + esc(n.t.grup) + '</span></button>' +
            '<dl><div><dt>Attığı</dt><dd>' + ondalik(n.t.at) + '</dd></div><div><dt>Yediği</dt><dd>' + ondalik(n.t.ye) + '</dd></div></dl>';
    }
    function haritaEnYakin(e) {
        var svg = $('hmHarita').querySelector('svg'); if (!svg || !haritaNoktalari.length) return;
        var r = svg.getBoundingClientRect(), o = svg.viewBox.baseVal.width / r.width;
        var x = (e.clientX - r.left) * o, y = (e.clientY - r.top) * o, en = null, d = Infinity;
        haritaNoktalari.forEach(function (n) { var u = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y); if (u < d) { d = u; en = n; } });
        if (en) haritaSec(en.i);
    }

    // ---------- favoriler ----------
    // Maç saati söylerken ayniTakim'in bulanık eşleşmesi yetmez (Fenerbahçe ile Fenerbahçe Koleji karışır):
    // kulüp eki dışındaki bütün kelimeler ve (A)/(B) harfi aynı olmalı.
    function tamAyni(a, b) {
        var x = takimKanon(a), y = takimKanon(b), p = kulupBul(a), q = kulupBul(b);
        if (p && q) return p === q && (!y.grp || x.grp === y.grp); // harfsiz ad kulübün bütün takımları demek
        return x.n === y.n && x.grp === y.grp && (x.n ? Object.keys(x.toks).every(function (t) { return y.toks[t]; }) : a === b);
    }
    function siradakiMac(ad) {
        var b = bugunISO();
        return MACLAR.filter(function (m) { return m.tarih >= b && !gectiMi(m.tarih, m.saat) && (tamAyni(m.a, ad) || tamAyni(m.b, ad)); })
            .sort(function (x, y) { return (x.tarih + x.saat).localeCompare(y.tarih + y.saat); })[0];
    }
    function favorileriCiz() {
        var l = favoriList();
        if (!l.length) {
            $('hmFavori').innerHTML = '<p class="hm-fav-ipucu">' + ikon('yildiz') + '<span>Takımını bulup favorile, sıradaki maçı burada dursun.</span></p>';
            return;
        }
        $('hmFavori').innerHTML = '<h2>Takımların</h2>' + l.slice(0, 3).map(function (ad) {
            var m = siradakiMac(ad);
            return '<button type="button" data-takim="' + esc(ad) + '">' + logo(ad) + '<span><b>' + esc(ad) + '</b><small>' +
                (m ? esc(gunAdi(m) + ' ' + m.saat + ', ' + kategori(m.kat) + ', ' + m.salon) : 'Yayımlanan programda maçı yok') + '</small></span></button>';
        }).join('');
    }

    // ---------- arama ----------
    var dizin = null;
    function dizinKur() {
        var gorulen = {}; dizin = [];
        function ekle(ad, bilgi) { var k = normalizeText(ad); if (!ad || gorulen[k]) return; gorulen[k] = 1; dizin.push({ ad: ad, k: k, bilgi: bilgi }); }
        if (KULUPLER) KULUPLER.takimlar.forEach(function (t) { ekle(t.ad, kulupYaslari(t.ad)); });
        MACLAR.forEach(function (m) { ekle(m.a, kategori(m.kat)); ekle(m.b, kategori(m.kat)); });
        ((STANDINGS && STANDINGS.ligler) || []).forEach(function (l) { l.gruplar.forEach(function (g) { g.takimlar.forEach(function (t) { ekle(t.takim, l.etiket); }); }); });
    }
    function aramaCiz() {
        if (!dizin) dizinKur();
        var q = normalizeText($('hmAraGirdi').value.trim()), l, bas = '';
        if (q.length < 2) {
            var fav = favoriList();
            l = (fav.length ? fav : ligdenOneri()).map(function (ad) { return { ad: ad, bilgi: '' }; });
            bas = l.length ? '<p class="hm-ara-bas">' + (fav.length ? 'Favori takımların' : 'Bugünlerde maçı olanlar') + '</p>' : '';
        } else {
            l = dizin.filter(function (d) { return d.k.indexOf(q) !== -1; })
                .sort(function (a, b) { return a.k.indexOf(q) - b.k.indexOf(q) || a.ad.localeCompare(b.ad, 'tr'); });
            if (!l.length) {
                $('hmAraSonuc').innerHTML = bosDurum('“' + esc($('hmAraGirdi').value.trim()) + '” bulunamadı', 'Kulübün kısa adını dene. Örneğin “Efes” ya da “Daçka”.');
                return;
            }
        }
        $('hmAraSonuc').innerHTML = bas + l.slice(0, 12).map(function (d) {
            var m = siradakiMac(d.ad);
            return '<button type="button" data-takim="' + esc(d.ad) + '">' + logo(d.ad) + '<span><b>' + esc(d.ad) + '</b><small>' +
                (m ? esc(gunAdi(m) + ' ' + m.saat + ', ' + kategori(m.kat)) : esc(d.bilgi || 'Takım sayfası')) + '</small></span></button>';
        }).join('') + (l.length > 12 ? '<p class="hm-ara-bas">' + (l.length - 12) + ' takım daha var, aramayı daralt.</p>' : '');
    }
    function ligdenOneri() {
        var o = [];
        gunListesi().slice(0, 1).forEach(function (g) { g.maclar.forEach(function (m) { [m.a, m.b].forEach(function (t) { if (o.indexOf(t) < 0 && takimLogoBul(t)) o.push(t); }); }); });
        return o.slice(0, 6);
    }
    function aramaAc() { $('hmAra').showModal(); $('hmAraGirdi').value = ''; aramaCiz(); $('hmAraGirdi').focus(); }

    // ---------- maç detayı ----------
    function macAc(m) {
        function takim(ad) { return '<button type="button" data-takim="' + esc(ad) + '">' + logo(ad) + '<b>' + esc(ad) + '</b><small>Takım sayfası</small></button>'; }
        $('hmMacDlgIc').innerHTML =
            '<div class="hm-md-ust"><h2 id="hmMacDlgBas">' + esc(m.gun + ' ' + m.saat) + '</h2><button type="button" class="hm-ok" data-kapat aria-label="Kapat">' + ikon('kapat') + '</button></div>' +
            '<p>' + esc(m.td) + ', ' + esc(kategori(m.kat)) + (m.grup ? ', ' + esc(m.grup) : '') + '</p>' +
            '<div class="hm-md-takim">' + takim(m.a) + '<span>karşı</span>' + takim(m.b) + '</div>' +
            '<a class="hm-btn hm-btn-ana" href="' + esc(salonMapsURL(m.salon)) + '" target="_blank" rel="noopener">' + ikon('konum') + 'Yol tarifi al</a>' +
            '<p class="hm-md-salon">' + esc(m.salon) + '</p>';
        $('hmMacDlg').showModal();
    }
    function kapat() { [$('hmAra'), $('hmMacDlg')].forEach(function (d) { if (d.open) d.close(); }); }

    // ---------- olaylar ----------
    document.addEventListener('click', function (e) {
        if (e.target.nodeName === 'DIALOG') { e.target.close(); return; } // arka plana dokununca kapat
        var el = e.target.closest('[data-ara],[data-kapat],[data-git],[data-gun],[data-saat],[data-saat-adim],[data-gun-tum],[data-mac],[data-lig],[data-metrik],[data-takim],[data-tum-tablo],[data-program],[data-hesap],[data-yenile]');
        if (!el || !el.closest('.hm,.ust')) return;
        var d = el.dataset;
        if ('ara' in d) aramaAc();
        else if ('kapat' in d) kapat();
        else if (d.git) showView(d.git);
        else if (d.gun) { durum.gun = d.gun; durum.saat = null; maclariCiz(); var b = $('hmGunler').querySelector('[aria-pressed="true"]'); if (b) b.focus({ preventScroll: true }); }
        else if (d.saat) saatSec(d.saat, true);
        else if (d.saatAdim) saatAdim(+d.saatAdim);
        else if ('gunTum' in d) gotoGun(durum.gun);
        else if (d.mac) macAc(MACLAR[+d.mac]);
        else if (d.lig) { durum.lig = +d.lig; tablolariCiz(); $('hmLigler').querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); }
        else if (d.metrik) { durum.metrik = d.metrik; tablolariCiz(); $('hmMetrik').querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); }
        else if (d.takim) { kapat(); showTakimProfil(d.takim); }
        else if ('tumTablo' in d) { showView('standings'); if (durum.lig) selectLig(durum.lig); }
        else if ('program' in d) openModal();
        else if (d.hesap) { showView('calc'); showCalc(d.hesap, document.querySelector('.calc-pick[data-calc="' + d.hesap + '"]')); }
        else if (d.yenile === 'maclar') yukleMaclar();
        else if (d.yenile === 'tablolar') yukleTablolar();
    });
    $('hmYay').addEventListener('keydown', function (e) {
        var n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (n) { e.preventDefault(); saatAdim(n, true); }
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.nodeName) && !document.querySelector('dialog[open],.modal-overlay.active')) { e.preventDefault(); aramaAc(); }
    });
    $('hmAraGirdi').addEventListener('input', aramaCiz);
    $('hmAraGirdi').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { var b = $('hmAraSonuc').querySelector('[data-takim]'); if (b && this.value.trim().length > 1) b.click(); }
    });
    $('hmHarita').addEventListener('pointermove', haritaEnYakin);
    $('hmHarita').addEventListener('pointerdown', haritaEnYakin);
    $('hmLiderler').addEventListener('pointerover', function (e) { var b = e.target.closest('[data-nokta]'); if (b) haritaSec(+b.dataset.nokta); });
    $('hmLiderler').addEventListener('focusin', function (e) { var b = e.target.closest('[data-nokta]'); if (b) haritaSec(+b.dataset.nokta); });
    // Logo dosyası yoksa kırık görsel göstermeyelim (error olayı kabarcıklanmaz, yakalama aşamasında dinle)
    document.addEventListener('error', function (e) { if (e.target.classList && e.target.classList.contains('hm-logo')) e.target.style.visibility = 'hidden'; }, true);

    var isle = {
        maclar: function (d) { dizin = null; durum.gun = null; maclariCiz(d.hata); favorileriCiz(); },
        tablolar: function (d) { dizin = null; tablolariCiz(d.hata); if (MACLAR.length) saatiCiz(); favorileriCiz(); sonuclariCiz(); },
        kulupler: function (d) { if (d.hata) return; dizin = null; if (MACLAR.length) saatiCiz(); if (STANDINGS) tablolariCiz(); favorileriCiz(); },
        sonuclar: sonuclariCiz,
        favoriler: favorileriCiz,
        gorunum: function (d) { if (d.ad === 'home') yenidenOlc(); }
    };
    Object.keys(isle).forEach(function (ad) {
        document.addEventListener('hoop:' + ad, function (e) { isle[ad](e.detail); });
        if (_sonHaber[ad]) isle[ad](_sonHaber[ad]);
    });

    // Genişlik değişince SVG'leri gerçek piksel ölçüsüyle yeniden çiz
    var sonGenislik = 0;
    function yenidenOlc() {
        var w = $('hmYay').clientWidth;
        if (!w || w === sonGenislik) return;
        sonGenislik = w;
        if (durum.gun) yayiCiz(false);
        if (durum.lig) tablolariCiz();
    }
    var bekle;
    window.addEventListener('resize', function () { clearTimeout(bekle); bekle = setTimeout(yenidenOlc, 120); });
    // "12 dk sonra" metni güncel kalsın
    setInterval(function () {
        if (_aktifView !== 'home' || document.hidden || !durum.gun || $('hmYay').contains(document.activeElement)) return;
        yayiCiz(false);
        var m = gunMaclari().filter(function (x) { return x.saat === durum.saat; });
        var sp = $('hmSaatBas').querySelector('span');
        if (sp && m.length) sp.textContent = m.length + ' maç, ' + kalan(durum.gun, durum.saat);
    }, 60000);
})();
