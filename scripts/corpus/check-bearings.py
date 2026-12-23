"""Check stated distances and compass directions against real coordinates.

    python3 -I scripts/corpus/check-bearings.py [--drafts] [id ...]

For structured items (nearby towns, things to do, nearby contrasts) whose note
says "N km <direction> of X" or "N km <direction>", the subject's coordinates
are read from its English Wikipedia article (the page itself, never the API),
the reference is X's article or, without "of X", the place's own coordinates.
Flags a direction more than 30 degrees off the true bearing or a distance more
than 25 % off the straight-line distance. Pages are cached in
.cache/wiki-coords.json; at most one request every two seconds.

Born from a third-pass check (2026-12-05) that found writers' own compass
directions to be the commonest residual error.
"""
import html
import io
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.parse

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
CACHE = os.path.join(ROOT, ".cache", "wiki-coords.json")
DIRS = {
    "north": 0, "north-northeast": 22.5, "northeast": 45, "north-east": 45, "east-northeast": 67.5, "east": 90,
    "east-southeast": 112.5, "southeast": 135, "south-east": 135, "south-southeast": 157.5, "south": 180,
    "south-southwest": 202.5, "southwest": 225, "south-west": 225, "west-southwest": 247.5, "west": 270,
    "west-northwest": 292.5, "northwest": 315, "north-west": 315, "north-northwest": 337.5,
}
PHRASE = re.compile(r"(?:about |roughly |some |nearly |around )?(?<![\d,])(\d+(?:,\d{3})*(?:\.\d+)?)\s*km\s+(" + "|".join(sorted(DIRS, key=len, reverse=True)) + r")\b(?:\s+of\s+([A-Z][\w'’.-]*(?:\s+[A-Z][\w'’.-]*){0,3}))?")

cache = json.load(io.open(CACHE, encoding="utf8")) if os.path.exists(CACHE) else {}
last = [0.0]
os.makedirs(os.path.dirname(CACHE), exist_ok=True)


def coords(title):
    if title in cache:
        return cache[title]
    wait = 2.0 - (time.time() - last[0])
    if wait > 0:
        time.sleep(wait)
    last[0] = time.time()
    url = "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"))
    out = subprocess.run(["curl", "-sS", "-L", "-m", "40", "-A", "Mozilla/5.0 terraclima-research", url], capture_output=True).stdout.decode("utf8", "replace")
    m = re.search(r'<span class="geo">\s*([-\d.]+)\s*;\s*([-\d.]+)\s*</span>', out)
    val = [float(m.group(1)), float(m.group(2))] if m else None
    cache[title] = val
    io.open(CACHE, "w", encoding="utf8").write(json.dumps(cache, indent=0))
    return val


def bearing_km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, [a[0], a[1], b[0], b[1]])
    d = 2 * 6371 * math.asin(math.sqrt(math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2))
    y = math.sin(lo2 - lo1) * math.cos(la2)
    x = math.cos(la1) * math.sin(la2) - math.sin(la1) * math.cos(la2) * math.cos(lo2 - lo1)
    return (math.degrees(math.atan2(y, x)) + 360) % 360, d


STATES = {"AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado", "CT": "Connecticut",
          "DE": "Delaware", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa",
          "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan",
          "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire",
          "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma",
          "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee",
          "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming"}


def subject_title(name, region):
    """Candidate article titles: a state code in the name wins over the place's own state."""
    head = re.split(r"\s*[(—–]", name)[0].strip()
    parts = [x.strip() for x in head.split(",")]
    core = parts[0]
    named = STATES.get(parts[1]) if len(parts) > 1 else None
    titles = [f"{core}, {named}"] if named else []
    return titles + [f"{core}, {region}", core]


def main():
    args = [a for a in sys.argv[1:] if a != "--drafts"]
    folder = os.path.join(ROOT, "data", "corpus", "drafts" if "--drafts" in sys.argv else "", "places")
    files = sorted(f for f in os.listdir(folder) if f.endswith(".json") and (not args or f[:-5] in args))
    problems, checked = [], 0
    for f in files:
        d = json.load(io.open(os.path.join(folder, f), encoding="utf8"))
        if not args and "verification" not in d:
            continue
        p = d["place"]
        here = [p["lat"], p["lon"]]
        items = [("settlementsWithinZone", s.get("name", ""), s.get("note", "")) for s in p.get("settlementsWithinZone", [])]
        items += [("thingsToDo", t.get("label", ""), t.get("note", "")) for t in p.get("thingsToDo", [])]
        items += [("nearbyContrasts", c.get("label", ""), c.get("note", "")) for c in p.get("nearbyContrasts", [])]
        for kind, name, note in items:
            text = html.unescape(note)
            for m in PHRASE.finditer(text):
                km, direction, ref = float(m.group(1).replace(",", "")), m.group(2).lower(), m.group(3)
                ref = ref.rstrip(".") if ref else ref  # "… west of Tucson." ends a sentence
                after = text[m.end(2):m.end(2) + 12]
                # "west and east" (two places) or "north of the border" (a reference we cannot place): skip.
                if after.startswith(" and "):
                    continue
                town = re.match(r"\s+of\s+(?:the\s+)?(?:town|city|village)\b", text[m.end(2):])
                downtown = re.match(r"\s+of\s+downtown\s+([A-Z][\w'’.-]*(?:\s+[A-Z][\w'’.-]*){0,2})", text[m.end(2):])
                if downtown:
                    ref = downtown.group(1)
                elif not ref and not town and re.match(r"\s+of\s+[a-z]", after):
                    continue
                # "Mount Bachelor is about 29 km southwest": the clause's own subject, not the item's name.
                lead = re.search(r"([A-Z][\w'’.-]*(?:\s+[A-Z][\w'’.-]*){0,3})\s+(?:is|lies|sits|stands)\s+$", text[:m.start()])
                subject = lead.group(1) if lead and not name.startswith(lead.group(1)) else name
                subj = next((c for t in subject_title(subject, p["region"]) if (c := coords(t))), None)
                base = here
                if ref:
                    base = next((c for t in subject_title(ref, p["region"]) if (c := coords(t))), None)
                if not subj or not base:
                    continue
                b, dist = bearing_km(base, subj)
                checked += 1
                off = abs((b - DIRS[direction] + 180) % 360 - 180)
                if off > 30 or abs(dist - km) > max(3, 0.25 * dist):
                    problems.append(f"{d['id']} {kind} “{subject}”: says {km:g} km {direction}{' of ' + ref if ref else ''}; coordinates give {dist:.0f} km at {b:.0f}°")
    print(f"check-bearings: {checked} stated directions checked; {len(problems)} disagree with coordinates")
    for x in problems:
        print("  " + x)


main()
