#!/usr/bin/env python3
"""Flag places whose monthly snowfall series (place.climate.snowCm, shown in the
precipitation chart, exports and the "best this month" ranking) disagrees with
the annual snowfall the place's own text gives for its station.

The generated Daymet record has no snowfall, so the authored series is what the
app shows. Round 27: Marquette's text said 259 cm (1991–2020 city station) while
its chart still summed to 442 cm. Fix by loading the station's NCEI 1991–2020
monthly normals (MLY-SNOW-NORMAL, inches x 2.54), not by editing the text.

Usage: python3 scripts/corpus/check-snowfall-series.py [ids...]
Exits 1 when a place outside KNOWN_UNSOURCED disagrees by more than 25%.
"""
import json, glob, re, sys

# Stations with no NCEI monthly snowfall normal; their series await a source
# (IMPROVE.md backlog 0k).
KNOWN_UNSOURCED = {"ellensburg-wa", "canaan-valley-wv", "mammoth-lakes-ca"}

# Only sentences about the place's own station: "<the|its|the town> ... station
# ... N cm of snow(fall)". Nearby places' stations are named, so they are skipped
# by requiring the figure to follow the place's own station wording.
OWN = re.compile(r"(?:The|the|its|Its) (?:[A-Z][\w.’' -]{0,40} )?(?:city’s own |city |town |village |campus )?(?:station|airport)(?:’s)?[^.;]{0,70}?(?:about|around|roughly|only about) (\d[\d,]*) cm(?: of snow(?:fall)?)? (?:a|per|each|in an average) (?:season|year|winter)")

def main(ids):
    ov = {o["placeId"]: o for o in json.load(open("src/data/generated/climate-v2/overlay.json"))}
    bad = []
    for f in sorted(glob.glob("data/corpus/places/*.json")):
        d = json.load(open(f)); pid = d["id"]
        if ids and pid not in ids: continue
        sc = d["place"].get("climate", {}).get("snowCm")
        if not sc or ov.get(pid, {}).get("climate", {}).get("snowCm"): continue
        total = sum(sc)
        # history.contrasts describes other towns.
        texts = [json.dumps(d.get("experience", {}), ensure_ascii=False), json.dumps({k: v for k, v in d.get("history", {}).items() if k != "contrasts"}, ensure_ascii=False),
                 json.dumps(d.get("profile", {}).get("deepSections", []), ensure_ascii=False),
                 d["place"].get("summaryImmersive", ""), d["place"].get("whyDistinct", "")]
        for t in texts:
            for m in OWN.finditer(t):
                v = int(m.group(1).replace(",", ""))
                if abs(v - total) / max(total, 1) > 0.25:
                    bad.append((pid, round(total), v, t[max(0, m.start() - 40):m.end()]))
    fails = [b for b in bad if b[0] not in KNOWN_UNSOURCED]
    for pid, tot, v, ctx in bad:
        tag = "known" if pid in KNOWN_UNSOURCED else "FAIL"
        print(f"{tag} {pid}: monthly series sums to {tot} cm, text says {v} cm | …{ctx}")
    print(f"check-snowfall-series: {len(fails)} mismatch(es)")
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(main(set(sys.argv[1:])))
