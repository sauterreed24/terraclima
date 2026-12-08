"""Would a place's reference station change if stations were ranked against its published elevation?

    python3 -I scripts/climate-data/check-station-choice.py [--drafts]

Station corrections (data/climate-v2/stations/station-bias.json, or the drafts'
station-entries.json) were chosen by distance plus a tenth of the elevation
difference from the climate anchor's tile reading. Paso Robles' tile reading
(284 m) was 61 m above the town's published elevation (223 m), which ranked
the airport on its plateau above the downtown station (round 13). For every
corrected place whose tile reading differs from place.elevationM by 25 m or
more, this re-ranks the GHCN-Daily temperature stations within 15 km against
the published elevation and prints CHANGES where the top station differs.
Needs .cache/ghcnd/ghcnd-stations.txt and ghcnd-inventory.txt.
"""
import io
import json
import math
import os
import sys
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
DRAFTS = "--drafts" in sys.argv


def read(path):
    return json.load(io.open(os.path.join(ROOT, path), encoding="utf8"))


def km(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    return 2 * 6371 * math.asin(math.sqrt(math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2))


stations = {}
for line in io.open(os.path.join(ROOT, ".cache/ghcnd/ghcnd-stations.txt"), encoding="utf8", errors="replace"):
    stations[line[0:11]] = (float(line[12:20]), float(line[21:30]), float(line[31:37]), line[41:71].strip())
inventory = defaultdict(dict)
for line in io.open(os.path.join(ROOT, ".cache/ghcnd/ghcnd-inventory.txt"), encoding="utf8"):
    inventory[line[0:11]][line[31:35]] = (int(line[36:40]), int(line[41:45]))
# A full correction needs temperature and precipitation: a fire-weather station without a rain gauge
# (West Glacier's, round 14) can only check temperature, and leaves the grid's rainfall unchecked.
temperature = [s for s in stations if "TMAX" in inventory[s] and "TMIN" in inventory[s] and "PRCP" in inventory[s]
               and inventory[s]["TMAX"][1] >= 1999 and inventory[s]["TMAX"][0] <= 2017 and inventory[s]["TMIN"][1] >= 1999
               and inventory[s]["PRCP"][1] >= 1999 and inventory[s]["PRCP"][0] <= 2017]

if DRAFTS:
    corrections = read("data/corpus/drafts/station-entries.json").get("station-bias", {})
    anchors = {a["id"]: a for a in read("data/corpus/drafts/anchors.json")["anchors"]}
    place_dir = "data/corpus/drafts/places"
else:
    corrections = read("data/climate-v2/stations/station-bias.json")["corrections"]
    anchors = {a["id"]: a for a in read("data/climate-v2/anchors.json")["anchors"]}
    place_dir = "data/corpus/places"

checked = changes = 0
for pid, entry in sorted(corrections.items()):
    path = os.path.join(ROOT, place_dir, f"{pid}.json")
    if pid not in anchors or not os.path.exists(path):
        continue
    anchor = anchors[pid]["climateAnchor"]
    published = read(os.path.join(place_dir, f"{pid}.json"))["place"]["elevationM"]
    if abs(published - anchor["elevationM"]) < 25:
        continue
    checked += 1
    near = [(km(anchor["lat"], anchor["lon"], stations[s][0], stations[s][1]), s) for s in temperature]
    near = [(d, s) for d, s in near if d <= 15]
    best = min(near, key=lambda t: t[0] + abs(stations[t[1]][2] - published) / 10)[1] if near else None
    chosen = entry["station"]["stationId"]
    flag = "CHANGES" if best and best != chosen else "same"
    changes += flag == "CHANGES"
    print(f"{flag:7s} {pid}: tile {anchor['elevationM']} m, published {published} m; chosen {chosen} {stations.get(chosen, ('', '', '', ''))[3]}; "
          f"top by published elevation {best} {stations.get(best, ('', '', '', ''))[3] if best else ''}")
print(f"check-station-choice: {checked} corrected places with a 25 m+ elevation gap; {changes} would change station")
