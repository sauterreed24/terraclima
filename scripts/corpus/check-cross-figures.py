#!/usr/bin/env python3
"""Flag figures that disagree with the climate record they are said to come from.

1. nearbyContrasts notes with a placeId: yearly precipitation, frost-free days and
   elevation must match that place (or this one) in the current record.
2. Yearly precipitation in the overview, seasons and history text must match the
   place's own record, unless the sentence names a station, a period, somewhere else,
   a distance or a second amount (a comparison).

Records are corrected and re-anchored over time; text that quotes them is not. In
December 2026 a review found 14 stale comparisons in finished profiles and 17
unfinished profiles contradicting their own charts.

    python3 scripts/corpus/check-cross-figures.py [ids...]
"""
import glob, json, re, sys

RECORDS = json.load(open("src/data/generated/climate-v2/records.json", encoding="utf8"))
RECORDS = RECORDS if isinstance(RECORDS, list) else RECORDS["records"]
CLIMATE = {r["placeId"]: r["periods"]["rolling-1996-2025"] for r in RECORDS}
PLACES = {}
for path in sorted(glob.glob("data/corpus/places/*.json")):
    entry = json.load(open(path, encoding="utf8"))
    PLACES[entry["id"]] = entry

NUM = r"(\d[\d,]*(?:\.\d+)?)"
YEARLY = re.compile(NUM + r" ?mm(?: of (?:rain|precipitation|rain and snow))?(?: falls?| arrives?)? (?:a|per|each|in an average) year|" + NUM + r" ?mm of (?:rain and snow|precipitation|rain) (?:fall )?(?:a|in a|per) year|" + NUM + r" ?mm/yr")
FROST = re.compile(NUM + r" frost-free days")
ELEV = re.compile(r"(?:at|in) an elevation of (?:about |roughly |around )?" + NUM + r" ?m\b")
ELSEWHERE = re.compile(r"station|normal|airport|gauge|19\d\d|20\d\d|coast|west side|slope|summit|crest|ridge|mountain|range|plateau|against|than|while|only \d|ranges?|between|upwind|forest|park|\bto\b \d", re.I)
value = lambda m: float(next(g for g in m.groups() if g).replace(",", ""))
near = lambda v, refs, share, floor: any(abs(v - r) <= max(share * r, floor) for r in refs)


def main(ids):
    bad = []
    for pid, entry in PLACES.items():
        if ids and pid not in ids:
            continue
        own = CLIMATE[pid]
        for i, c in enumerate(entry["place"].get("nearbyContrasts") or []):
            other = CLIMATE.get(c.get("placeId"))
            note = c.get("note") or ""
            if not other or re.search(r"station|normal|airport|gauge", note, re.I):
                continue
            where = f"{pid} nearbyContrasts[{i}] ({c['placeId']})"
            for m in YEARLY.finditer(note):
                if not near(value(m), [own["annualPrecipMm"], other["annualPrecipMm"], abs(own["annualPrecipMm"] - other["annualPrecipMm"])], .03, 8):
                    bad.append((where, m.group(0), f"record {other['annualPrecipMm']:.0f} mm"))
            for m in FROST.finditer(note):
                if not near(value(m), [own["frostFreeDays"], other["frostFreeDays"], abs(own["frostFreeDays"] - other["frostFreeDays"])], .05, 6):
                    bad.append((where, m.group(0), f"record {other['frostFreeDays']:.0f} days"))
            for m in ELEV.finditer(note):
                if not near(value(m), [entry["place"]["elevationM"], PLACES[c["placeId"]]["place"]["elevationM"]], .02, 15):
                    bad.append((where, m.group(0), f"profile {PLACES[c['placeId']]['place']['elevationM']} m"))
        history, x = entry.get("history") or {}, entry.get("experience") or {}
        texts = {f"place.{k}": entry["place"].get(k) for k in ("summaryShort", "summaryImmersive", "whyDistinct")}
        texts |= {"experience.feel": x.get("feel")} | {f"history.{k}": history.get(k) for k in ("why", "immersive", "feel")}
        for field, text in texts.items():
            for sentence in re.split(r"(?<=[.!?;])\s+", text or ""):
                if ELSEWHERE.search(YEARLY.sub("", sentence)) or re.search(r"\d ?km\b", sentence) or len(re.findall(r"\d ?mm\b", sentence)) > 1:
                    continue
                for m in YEARLY.finditer(sentence):
                    if not near(value(m), [own["annualPrecipMm"]], .12, 15):
                        bad.append((f"{pid} {field}", m.group(0), f"record {own['annualPrecipMm']:.0f} mm"))
    for where, said, rec in bad:
        print(f"FAIL {where}: “{said}”, {rec}")
    print(f"check-cross-figures: {len(bad)} mismatch(es)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(set(sys.argv[1:])))
