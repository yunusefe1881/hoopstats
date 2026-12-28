#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Istanbul altyapi kuluplerinin listesini data/teams.json'a yazar.

Kaynak: TBF Istanbul'un herkese acik Google Drive klasoru (update_matches.py ile ayni).
  - Ana klasordeki guncel "XX.HAFTA" tablolari
  - "Arsiv ( Mac Programlari )" / "<sezon> Sezonu" / "Yerel Ligler" icindeki gecmis haftalar

Bu sezon ve gecen sezon U10-U18 maci olan her kulup listeye girer. Ayni kulubun farkli
yazimlari ("X S.K (A)", "X SK", "X SPOR KULÜBÜ") anahtar() ile birlestirilir; kural disi
yazimlar ES_AD tablosundadir. Biten sezon her gece yeniden indirilmez, dosyadan devralinir.

Bagimlilik YOK. Calistir:  python scripts/update_teams.py
"""

import json
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

from update_matches import (
    FOLDER_LIST_URL, ROOT, _fold, fetch, list_week_sheets, parse_sheet,
)

OUT_PATH = ROOT / "data" / "teams.json"
STANDINGS_PATH = ROOT / "data" / "standings.json"
KLASOR_URL = "https://drive.google.com/embeddedfolderview?id={id}#list"

# Kuralla yakalanamayan ama ayni kulup olan yazimlar (yazim hatasi, kisaltma, sponsor adi).
# Yeni bir cift eklerken emin ol: yanlis birlestirme, cift kayittan kotudur.
# (Or. DEV ADIM ile DEV ADIM İSTANBUL birbirine karsi oynadi: ayri kulupler.)
ES_AD = {
    "ALLSTARS İSTANBUL": ["ALLSTARS", "ALLSTARS İSTANBUL BASK. AKD."],
    "ALTINYILDIZ": ["ALTINYILDIZ İSTANBUL"],
    "ALTİUS SPORTS ACADEMY": ["ALTİUS SPORT ACADEMY"],
    "ATAKENT 34": ["ATAKENT 34S.K"],
    "ATLETİK SPORTİF": ["ATLETİK SPORTİF İSTANBUL"],
    "AVCILAR DEMİRORDU": ["AVCILAR DEMİRORDUSPOR"],
    "AVCILAR TANYILDIZI": ["AVCILAR TANYIDIZI"],
    "AVRASYA AKADEMİ": ["AVRASYA AKADEMİ S."],
    "AVRUPA SPOR AKADEMİSİ": ["AVRUPA SPOR AKADEMESİ"],
    "AYKA YETENEK": ["AYKA"],
    "AÇI OKULLARI": ["AÇI OKULARI"],
    "11 ARTHLETİC": ["11 ARTH"],
    "2014 MALTEPE": ["2014 MALTEPE GENÇLİK"],
    "BAHÇELİEVLER BLD.": ["BAHÇEİEVLER BLD"],
    "BAHÇELİEVLER OPTİMUM": ["BAHÇELEVLER OPTİMUM", "BAHÇELİVLER OPTİMUM", "B.OPTİMUM"],
    "BAHÇEŞEHİR AKADEMİ": ["BAHÇEŞEHİR AKADEMİK"],
    "BAHÇEŞEHİR BASKET VE İHT.": ["B.ŞEHİR BASKET VE İHTİSAS"],
    "BAHÇEŞEHİR OKULLARI": ["BAHÇEŞEHİR OKULLAR", "BAHÇEŞEHİR OKULLARI B"],
    "BASKETBOLUN YILDIZLARI": ["BASKETBOLUN YILDIZLAR MUDA A.", "BASKETBOLUN YILDIZLARI MUDA A.",
                               "BASKETBOLUN YILDIZLARI MUDA AKD."],
    "BASKETS": ["BASKET SPOR KULÜBÜ (BASKETS)"],
    "BEYLİKDÜZÜ BASKETBOL İHTİSAS": ["10 BURGER BEYLİKDÜZÜ BASK. İHT.", "10 BURGER BEYLİKDÜZÜ BASKETBOL"],
    "BEYLİKDÜZÜ ULUS SPOR AKADEMİ": ["BEYLİKDÜZÜ ULUS"],
    "BEŞİKTAŞ": ["BEŞİKTAŞ B"],
    "BÜYÜKÇEKMECE ATLETİK BASKETBOL": ["BÜYÜKÇEKMECE ATLETİK"],
    "CEDİ OSMAN BASKETBOL": ["PİZZABULLS CEDİ OSMAN BASK.", "PİZZABULLS CEDİ OSMAN BASK. AKD.",
                             "PİZZABULLS CEDİ OSMAN B. A."],
    "DIAMOND&ONE BASKETBOL AKD.": ["DİAMOND&ONE BASKETBOL"],
    "DOSTLUK SPOR": ["DOSTLUKSPOR"],
    "ELİT AKADEMİ SPORTİF": ["ELİT AKADEMİ"],
    "ENERJİ MOTİVASYON ADRENALİN": ["ENERJLİ MOTİVASYON ADRENALİN"],
    "EVOLOG DAÇKA ŞERİFALİ": ["DAÇKA ŞERİFALİ", "EVOLOG DAÇŞA ŞERİFALİ"],
    "EYÜP BASKET": ["EYÜP BASKET GENÇLİK"],
    "FAVORİ İSTANBUL": ["FAVORİ"],
    "FENERBAHÇE": ["FENERAHÇE"],
    "FESA": ["FEHMİ SADIKOĞKU (FESA)", "FEHMİ SADIKOĞLU (FESA)"],
    "FMV ERENKÖY IŞIK": ["ERENKÖY FMV IŞIK"],
    "FMV ISPARTAKULE IŞIK OKULLARI": ["FMV ISPARTAKULE IŞIK", "FMV IŞIK ISPARTAKULE"],
    "FMV IŞIK": ["FMV IŞIKSPOR"],
    "FMV NİŞANTAŞI": ["FMV NİŞANTAŞI IŞIK"],
    "GALATASARAY": ["G.SARAY"],
    "KEMER BASKET": ["İSTANBUL KEMER BASKETBOL"],
    "KIZILTOPRAK 2004": ["KIZILTOPRAK"],
    "MODA": ["MODA SPOR KULÜBÜ DERNEĞİ"],
    "MİMAR SİNAN KOLEJİ": ["MİMAR SİNAN KOL."],
    "NO 23 BASKETBOL AKADEMİ": ["NO 23 BASKETBOL AKADEMİ SPOR AŞ"],
    "OLİMPİK YILDIZLAR": ["OLİMPİK YILDIZLARI"],
    "PARLAYAN YILDIZLAR": ["PARLAYAN YILDIZLARI"],
    "PERTEVNİYAL": ["PERTENVİYAL"],
    "PETNA": ["PENTA"],
    "PROF. ALİ KEMAL YİĞİTOĞLU OKULLARI": ["SARIYER PROF. ALİ KEMAL YİĞİTOĞLU O."],
    "ROTARY 100. YIL ANADOLU LİSESİ": ["ROTARY 100. YIL A.L", "ROTARY 100.YIL AND. LİS."],
    "SUADİYE BASKETBOL": ["SUADİIYE BASKETBOL"],
    "TEŞVİKİYE": ["TEŞVİKİYE SK.K"],
    "TİTAN AKADEMİ": ["TİTAN AKADEMİ B"],
    "UFUKCAN AYDIN": ["UFUKCAN AYDIN BASKETBOL", "UFUKCAN AYDIN GELİŞİM"],
    "YENİ LEVENT": ["YENİ LEVENT BASKETBOL"],
    "YSK YILDIRIM": ["YILDIRIM SPOR"],
    "ÖNCÜ": ["1958 ÖNCÜ"],
    "ÜMRANİYE BLD.": ["ÜMRANİYE BLD. GENÇLİK"],
    "İLAB BASKETBOL": ["ILAB SİGORTAMNET"],
    "İSTANBUL 10": ["10 SPOR KULÜBÜ"],
    "İSTANBUL ALFA": ["İSTANBIL ALFA"],
    "İSTANBUL BBSK": ["İSTANBUL BŞB.", "İBB"],
    "İSTANBUL MARMARA": ["MARMARA SPOR"],
    "İSTANBUL PANTERLERİ": ["İSTANBUL PANTERNLERİ"],
    "İSTANBUL UTKU": ["UTKU SPOR"],
    "İSTANBUL ÇEKMEKÖY SPORTİF": ["ÇEKMEKÖY SPORTİF"],
    "İSTANBUL ÜNİVERSİTESİ": ["İSTANBUL ÜNİVERSİTESİ S.B.K."],
    "İSTANBULL'S": ["İSTANBULSS", "İSTANUBULLS"],
    "İTO EĞT. ve SOS. HİZM.": ["İTO EĞT. VE SOS. HİZ.", "İTO EĞİTİM VE SOSYAL HİZ.", "İTO EĞİTİM VE SOSYAL İZ."],
    "İTÜ GVO": ["İTÜ GELİŞTİRME VAKFI"],
}

KISALTMA = {
    "akd": "akademi", "academy": "akademi", "bld": "belediye", "belediyesi": "belediye",
    "belediyespor": "belediye", "iht": "ihtisas", "bask": "basketbol", "ist": "istanbul",
    "unv": "universitesi", "univ": "universitesi", "akad": "akademi", "basket": "basketbol",
}
KULUP_EKI = re.compile(r"(\s+(s\s?k|spor kulubu|sporkulubu|spor|kulubu))+$")
GRUP_HARFI = re.compile(r"\(\s*[A-Z]?\d?\s*\)")
YER_TUTUCU = re.compile(r"galibi|maglubu|^bay$|^\W*$", re.I)


def sade(ad):
    """Takim harfini atar: 'BEŞİKTAŞ (A)' -> 'BEŞİKTAŞ'."""
    return re.sub(r"\s+", " ", GRUP_HARFI.sub("", ad.strip())).strip()


def anahtar(ad):
    """Yazim farklarini esitleyen kulup anahtari."""
    n = re.sub(r"[.'’]", " ", _fold(sade(ad)))
    n = re.sub(r"[^a-z0-9&]+", " ", n).strip()
    n = KULUP_EKI.sub("", n)
    k = "".join(KISALTMA.get(t, t) for t in n.split() if t not in ("vak", "ve"))
    return ES_ANAHTAR.get(k, k)


ES_ANAHTAR = {}
ES_ANAHTAR = {anahtar(y): anahtar(ad) for ad, l in ES_AD.items() for y in l}


def gorunen_ad(yazimlar):
    """En sik yazimi secer, sondaki kulup ekini temizler (tek kisa kelimede 'SK' kalir)."""
    ad = max(yazimlar, key=lambda y: (yazimlar[y], -len(y), y))
    kisa = re.sub(r"(\s+(S\.?\s?K\.?|SPOR KULÜBÜ|SPOR AŞ))+$", "", ad).strip()
    return kisa if len(kisa) > 5 or kisa == ad else kisa + " SK"


def kategoriler(kat):
    """'U16KB (ERT.)' -> [('U16K','B')]; buyukler ve umitler altyapi sayilmaz."""
    m = re.match(r"((?:U\d\d-?)+)\s*([EK])([ABC]?)", kat.strip().upper())
    if not m:
        return []
    lig = "" if "ELEME" in kat.upper() else m.group(3)
    return [(y + m.group(2), lig) for y in re.findall(r"U\d\d", m.group(1))]


def klasor(kimlik):
    html = fetch(KLASOR_URL.format(id=kimlik)).decode("utf-8", "replace")
    return [(i, a.strip()) for i, a in re.findall(
        r'id="entry-([A-Za-z0-9_-]+)".*?flip-entry-title[^>]*>([^<]+)<', html, re.S)]


def sezon_klasorleri():
    """[('2026-2027', klasor_id), ...] yeniden eskiye."""
    ana = fetch(FOLDER_LIST_URL).decode("utf-8", "replace")
    arsiv = next(i for i, a in re.findall(
        r'id="entry-([A-Za-z0-9_-]+)".*?flip-entry-title[^>]*>([^<]+)<', ana, re.S)
        if _fold(a).startswith("arsiv"))
    s = [(re.match(r"\d{4}-\d{4}", a).group(0), i) for i, a in klasor(arsiv) if re.match(r"\d{4}-\d{4}", a)]
    return sorted(s, reverse=True)


def hafta_tablolari(sezon_id):
    yerel = next(i for i, a in klasor(sezon_id) if _fold(a).startswith("yerel"))
    return [(i, a) for i, a in klasor(yerel) if re.search(r"\d+\.\s*HAFTA", a, re.I)]


def maclar(tablolar):
    """Tum tablolar okunur; biri bile okunamazsa hata yukselir (eksik liste yazilmasin)."""
    with ThreadPoolExecutor(4) as h:
        return [m for liste in h.map(lambda t: parse_sheet(*t), tablolar) for m in liste]


class Liste:
    def __init__(self):
        self.k = {}

    def kulup(self, ad):
        return self.k.setdefault(anahtar(ad), {
            "yazim": Counter(), "bu": {}, "once": {}, "sayim_bu": Counter(), "sayim_once": Counter()})

    def ekle(self, mac_listesi, hangi):
        for m in mac_listesi:
            kat = kategoriler(m["kat"])
            if not kat:
                continue
            for ad in (m["a"], m["b"]):
                if YER_TUTUCU.search(_fold(sade(ad))):
                    continue
                c = self.kulup(ad)
                c["yazim"][sade(ad)] += 0
                c["sayim_" + hangi][sade(ad)] += 1
                for yas, lig in kat:
                    c[hangi].setdefault(yas, set()).update(lig)


def main():
    sezonlar = sezon_klasorleri()
    (bu, bu_id), (once, once_id) = sezonlar[:2]
    eski = json.loads(OUT_PATH.read_text(encoding="utf-8")) if OUT_PATH.exists() else {}

    liste = Liste()
    tablolar = hafta_tablolari(bu_id) + list_week_sheets()
    bu_mac = maclar(tablolar)
    liste.ekle(bu_mac, "bu")
    print(f"{bu}: {len(tablolar)} hafta, {len(bu_mac)} mac")

    if eski.get("sezon") == bu and eski.get("onceki") == once and "--tum" not in sys.argv:
        for t in eski["takimlar"]:
            if t.get("once"):
                c = liste.kulup(t["ad"])
                for y in t["yazim"]:
                    c["yazim"][y] += 0
                c["sayim_once"][t["ad"]] += 1
                for yas, lig in t["once"].items():
                    c["once"].setdefault(yas, set()).update(lig)
    else:
        tablolar = hafta_tablolari(once_id)
        once_mac = maclar(tablolar)
        liste.ekle(once_mac, "once")
        print(f"{once}: {len(tablolar)} hafta, {len(once_mac)} mac")

    # Logolar ve TBF'nin resmi yazimlari puan tablosundan
    logolar, sahipsiz = {}, set()
    for lig in json.loads(STANDINGS_PATH.read_text(encoding="utf-8")).get("ligler", []):
        for g in lig["gruplar"]:
            for t in g["takimlar"]:
                a = anahtar(t["takim"])
                if a in liste.k:
                    liste.k[a]["yazim"][sade(t["takim"])] += 0
                    if t.get("logo"):
                        logolar.setdefault(a, t["logo"])
                else:
                    sahipsiz.add(t["takim"])
    if sahipsiz:
        print("Tablolarda olup programda bulunamayan:", ", ".join(sorted(sahipsiz)))

    takimlar = []
    for a, c in liste.k.items():
        t = {"ad": gorunen_ad(c["sayim_bu"] or c["sayim_once"]), "yazim": sorted(c["yazim"])}
        for alan in ("bu", "once"):
            if c[alan]:
                t[alan] = {y: "".join(sorted(c[alan][y])) for y in sorted(c[alan])}
        if a in logolar:
            t["logo"] = logolar[a]
        takimlar.append(t)
    takimlar.sort(key=lambda t: t["ad"])

    # Beklenmedik bir kuculme veri hatasidir; eski liste korunur.
    if eski.get("sezon") == bu and len(takimlar) < 0.9 * len(eski["takimlar"]):
        print(f"HATA: takim sayisi {len(eski['takimlar'])} -> {len(takimlar)}; eski liste korunuyor.", file=sys.stderr)
        sys.exit(1)

    bugun = datetime.now(timezone(timedelta(hours=3))).date().isoformat()
    if eski.get("takimlar") == takimlar and eski.get("sezon") == bu:
        print("Degisiklik yok.")
        return
    OUT_PATH.write_text(json.dumps(
        {"guncelleme": bugun, "sezon": bu, "onceki": once, "takimlar": takimlar},
        ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(takimlar)} kulup ({sum('bu' in t for t in takimlar)} bu sezon, "
          f"{len(logolar)} logolu) -> {OUT_PATH}")


if __name__ == "__main__":
    main()
