"""Fit station corrections for places whose Daymet grid breaks part-way through the record.

    python3 -I scripts/climate-data/period-bias.py [--ids a,b] [--write]

Around 2012-2014 NOAA's copies of many Mexican stations end. Daymet, which reads those copies, then
fills the gap from farther away: rain falls by up to three quarters at gauges that measured no such
change, and temperatures jump by 1-9 C. One correction for the whole record cannot repair that.

data/climate-v2/stations/grid-breaks.json holds the reviewed plan (which station, which method, why).
For each planned place this script pairs the station's days with the place's Daymet pixel, before and
after the break, and works out for each calendar month
  - rain: station total / grid total over the months the gauge reported (25 or more valid days)
  - temperature: mean station-minus-grid difference (90 or more paired days)
A month's ratio leans on the period's annual ratio with the weight of 25 mm of grid rain, so a nearly
rainless month cannot swing it (docs/CLIMATE-DATA-V2.md gives the tests behind that choice).
"drift" plans have no single representative gauge. They use only the change in the station/grid ratio
at the break, the median over several gauges within 30 km, so the place keeps the grid's own level.
With --write the figures go into station-bias.json, which generate.ts applies.

Needs numpy, the Daymet cache, and network access on the first run: SMN daily files (preferred, they
run to the present) go to .cache/smn, GHCN-Daily files to .cache/ghcnd/by-station, and NOAA's daily
summaries of airport reports (ids starting GSOD; temperature only) to .cache/gsod.
"""
import csv
import datetime as dt
import gzip
import io
import json
import math
import os
import re
import subprocess
import sys

import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
STATIONS = os.path.join(ROOT, "data/climate-v2/stations")
Y0, NY = 1991, 35
SMN = "https://smn.conagua.gob.mx/tools/RESOURCES/Normales_Climatologicas/Diarios"
GSOD = "https://www.ncei.noaa.gov/data/global-summary-of-the-day/access"
GHCN = "https://www.ncei.noaa.gov/pub/data/ghcn/daily/by_station"
STATES = ("x ags bc bcs camp coah col chis chih df dgo gto gro hgo jal mex mich mor nay nl oax pue qro "
          "qroo slp sin son tab tamps tlax ver yuc zac").split()
MONTH = np.array([[(dt.date(y, 1, 1) + dt.timedelta(k)).month - 1 for k in range(365)] for y in range(Y0, Y0 + NY)])
MIN_DAYS_IN_MONTH = 25
MIN_PAIRED_DAYS = 90
PRIOR_MM = 25.0
MIN_GAUGE_YEARS = 5


def load(path):
    return json.load(io.open(path, encoding="utf8"))


def km(a, b, c, d):
    p, q = math.radians(a), math.radians(c)
    return 12742 * math.asin(math.sqrt(math.sin((q - p) / 2) ** 2 + math.cos(p) * math.cos(q) * math.sin(math.radians(d - b) / 2) ** 2))


def fetch(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(["curl", "-sS", "-f", "--retry", "3", "-m", "180", "-o", path + ".part", url], check=True)
        os.rename(path + ".part", path)
    return path


def grid(place):
    out = np.zeros((3, NY, 365))
    for y in range(NY):
        lines = io.open(os.path.join(ROOT, ".cache/daymet", place, f"{Y0 + y}.csv")).read().split("\n")
        h = next(i for i, l in enumerate(lines) if l.startswith("year,"))
        cols = [c.split(" ")[0] for c in lines[h].split(",")]
        rows = [l.split(",") for l in lines[h + 1:] if l.strip()]
        for j, name in enumerate(("prcp", "tmax", "tmin")):
            out[j, y] = [float(r[cols.index(name)]) for r in rows]
    return out


def station(sid):
    """(header, [prcp, tmax, tmin] by year and day), with failed checks blanked."""
    v = np.full((3, NY, 366), np.nan)
    head = {}
    if sid.startswith("MXN"):
        code = sid[-5:]
        path = fetch(f"{SMN}/{STATES[int(code[:2])]}/dia{code}.txt", os.path.join(ROOT, ".cache/smn", f"dia{code}.txt"))
        for line in io.open(path, encoding="utf8", errors="replace"):
            if line.startswith(" ") and ":" in line:
                k, x = line.split(":", 1)
                head[k.strip()] = x.strip()
            elif re.match(r"\d{4}-", line):
                p = line.rstrip("\n").split("\t")
                d = dt.date.fromisoformat(p[0][:10])
                if Y0 <= d.year < Y0 + NY:
                    for j, c in ((0, 1), (1, 3), (2, 4)):
                        try:
                            v[j, d.year - Y0, (d - dt.date(d.year, 1, 1)).days] = float(p[c])
                        except (ValueError, IndexError):
                            pass
    elif sid.startswith("GSOD"):
        for y in range(Y0, Y0 + NY):
            path = fetch(f"{GSOD}/{y}/{sid[4:]}.csv", os.path.join(ROOT, ".cache/gsod", f"{sid[4:]}-{y}.csv"))
            for row in csv.DictReader(io.open(path, encoding="utf8")):
                head = {"NOMBRE": row["NAME"], "LATITUD": row["LATITUDE"], "LONGITUD": row["LONGITUDE"], "ALTITUD": row["ELEVATION"]}
                d = dt.date.fromisoformat(row["DATE"])
                for j, c in ((1, "MAX"), (2, "MIN")):
                    if float(row[c]) < 900:
                        v[j, y - Y0, (d - dt.date(y, 1, 1)).days] = (float(row[c]) - 32) / 1.8
    else:
        path = fetch(f"{GHCN}/{sid}.csv.gz", os.path.join(ROOT, ".cache/ghcnd/by-station", f"{sid}.csv.gz"))
        for line in gzip.open(path, "rt"):
            p = line.split(",")
            if p[2] in ("PRCP", "TMAX", "TMIN") and p[1] >= str(Y0) and not p[5]:
                d = dt.date(int(p[1][:4]), int(p[1][4:6]), int(p[1][6:8]))
                if d.year < Y0 + NY:
                    v[("PRCP", "TMAX", "TMIN").index(p[2]), d.year - Y0, (d - dt.date(d.year, 1, 1)).days] = float(p[3]) / 10
    v[0][(v[0] > 600) | (v[0] < 0)] = np.nan
    v[1:][:, (v[1] < v[2])] = np.nan
    # A month whose daily rain repeats another month's exactly was typed in twice: drop the later one.
    seen = set()
    for y in range(NY):
        for m in range(12):
            days = np.where(MONTH[y] == m)[0]
            a = v[0, y, days[:28]]
            if np.nansum(a > 0) >= 4:
                key = tuple(np.nan_to_num(a, nan=-1))
                if key in seen:
                    v[0, y, days] = np.nan
                seen.add(key)
    return head, v


def monthly_rain(v, g):
    """Station and grid month totals, both over the days the gauge reported, scaled to the full month."""
    s = np.full((NY, 12), np.nan)
    q = s.copy()
    for y in range(NY):
        for m in range(12):
            days = np.where(MONTH[y] == m)[0]
            ok = ~np.isnan(v[0, y, days])
            if ok.sum() >= MIN_DAYS_IN_MONTH:
                s[y, m] = v[0, y, days][ok].sum() * len(days) / ok.sum()
                q[y, m] = g[0, y, days][ok].sum() * len(days) / ok.sum()
    return s, q


def ratios(s, q):
    """12 station/grid ratios, dry months leaning on the annual one, scaled to keep the period's total."""
    n = (~np.isnan(s)).sum(0)
    if n.min() < 1:
        return None, 0
    a, b = np.nanmean(s, 0), np.nanmean(q, 0)
    year = a.sum() / b.sum()
    out = (a + PRIOR_MM * year) / (b + PRIOR_MM)
    return out * a.sum() / (out * b).sum(), int(n.min())


def deltas(v, g, j, years):
    out, least = [], 10 ** 6
    for m in range(12):
        d = np.concatenate([(v[j, y, :365] - g[j, y])[MONTH[y] == m] for y in years])
        d = d[~np.isnan(d)]
        least = min(least, len(d))
        out.append(float(d.mean()) if len(d) else float("nan"))
    return out, least


def best_break(series, first=2010, last=2016):
    """First year of the later level: the split that leaves the least scatter around two means."""
    series = [x for x in series if x is not None]
    best = None
    for b in range(first, last + 1):
        total = 0.0
        for x in series:
            for part in (x[:b - Y0], x[b - Y0:]):
                part = part[~np.isnan(part)]
                if len(part) < 2:
                    total = math.inf
                else:
                    total += ((part - part.mean()) ** 2).sum()
        if best is None or total < best[0]:
            best = (total, b)
    return best[1] if best and math.isfinite(best[0]) else 2013


def ghcn_header(sid):
    text = io.open(fetch("https://www.ncei.noaa.gov/pub/data/ghcn/daily/ghcnd-stations.txt",
                         os.path.join(ROOT, ".cache/ghcnd/ghcnd-stations.txt")), encoding="utf8").read()
    line = next(l for l in text.split("\n") if l.startswith(sid))
    return float(line[12:20]), float(line[21:30]), float(line[31:37]), line[41:71].strip()


def ref(sid, anchor, override, usable):
    head, _ = station(sid)
    num = lambda t: float(re.match(r"[-\d.]+", t).group())
    if head:
        lat, lon, z, name, net = num(head["LATITUD"]), num(head["LONGITUD"]), num(head["ALTITUD"]), head["NOMBRE"], "GSOD" if sid.startswith("GSOD") else "SMN"
    else:
        (lat, lon, z, name), net = ghcn_header(sid), "GHCNd"
    lat, lon = override.get("lat", lat), override.get("lon", lon)
    return {"network": net, "stationId": sid, "name": name, "lat": round(lat, 4), "lon": round(lon, 4), "elevationM": z,
            "distanceKm": round(km(anchor["lat"], anchor["lon"], lat, lon), 1),
            "elevationDeltaM": round(z - anchor["elevationM"]), "usableYears": int(usable)}


def fit(place, plan, anchor):
    g = grid(place)
    out = {}
    rain = plan.get("rain")
    if rain and rain["method"] == "gauge":
        periods = []
        used = 0
        sids = rain["stations"]
        s = q = None
        for sid in sids:  # a list means successive gauges on the same site or lake
            head, v = station(sid)
            first = rain.get("firstYear", Y0)
            v[0, :first - Y0] = np.nan
            for day in rain.get("excludeDays", {}).get(sid, []):
                d = dt.date.fromisoformat(day)
                v[0, d.year - Y0, (d - dt.date(d.year, 1, 1)).days] = np.nan
            a, b = monthly_rain(v, g)
            s, q = (a, b) if s is None else (np.where(np.isnan(s), a, s), np.where(np.isnan(s), b, q))
        ok = (~np.isnan(s)).sum(1) >= 8
        with np.errstate(all="ignore"):
            series = np.where(ok, np.log(np.nansum(s, 1) / np.nansum(q, 1)), np.nan)
        b = rain.get("breakYear") or best_break([series])
        last = rain.get("lastYear", Y0 + NY - 1)
        for start, end in [(Y0, last)] if rain.get("whole") else [(Y0, b - 1), (b, last)]:
            if "only" in rain and (rain["only"] == "after") != (start == b):
                continue
            sl = slice(start - Y0, end - Y0 + 1)
            r, n = ratios(s[sl], q[sl])
            if n < rain.get("minYears", MIN_GAUGE_YEARS):
                raise SystemExit(f"{place}: rain {start}-{end} has only {n} gauge years in its thinnest month")
            total = float(np.nanmean(s[sl], 0).sum()), float(np.nanmean(q[sl], 0).sum())
            periods.append({"fromYear": start, "toYear": end, "monthlyRatio": [round(x, 2) for x in r], "gaugeYears": n,
                            "gaugeMm": round(total[0]), "gridMm": round(total[1])})
            used += int(ok[sl].sum())
        if last < Y0 + NY - 1:
            # No gauge covers the last years: hold them at the corrected mean of the period before.
            p = periods[-1]
            month_sum = lambda a, b2: np.array([[g[0, y][MONTH[y] == m].sum() for m in range(12)] for y in range(a - Y0, b2 - Y0 + 1)]).mean(0)
            level = month_sum(p["fromYear"], p["toYear"]) * np.array(p["monthlyRatio"]) / month_sum(last + 1, Y0 + NY - 1)
            periods.append({"fromYear": last + 1, "toYear": Y0 + NY - 1, "monthlyRatio": [round(float(x), 2) for x in level],
                            "gaugeYears": 0, "basis": "held-at-gauge-level"})
        out["precipPeriods"] = periods
        out["_rainRef"] = ref(sids[-1], anchor, rain.get("station", {}), used)
    elif rain and rain["method"] == "drift":
        b = rain["breakYear"]
        before, after, used = [], [], []
        for group in rain["stations"]:  # a list inside the list: successive gauges on one site
            sid, s, q = group if isinstance(group, str) else group[0], None, None
            for member in [group] if isinstance(group, str) else group:
                a, c = monthly_rain(station(member)[1], g)
                s, q = (a, c) if s is None else (np.where(np.isnan(s), a, s), np.where(np.isnan(s), c, q))
            (r1, n1), (r2, n2) = ratios(s[:b - Y0], q[:b - Y0]), ratios(s[b - Y0:], q[b - Y0:])
            if min(n1, n2) < 5:
                raise SystemExit(f"{place}: {sid} has {n1}/{n2} gauge years before/after {b}")
            before.append(r1)
            after.append(r2)
            where = ref(sid, anchor, {}, 0)
            used.append({"stationId": sid, "name": where["name"], "distanceKm": where["distanceKm"],
                         "elevationDeltaM": where["elevationDeltaM"], "gaugeYears": [n1, n2],
                         "annualRatio": [round(float(np.nanmean(s[a], 0).sum() / np.nanmean(q[a], 0).sum()), 2)
                                         for a in (slice(0, b - Y0), slice(b - Y0, None))]})
        r = np.median(np.array(after) / np.array(before), 0)
        early = rain.get("correct") == "before"  # the grid was wrong until the break, not after it
        if early:
            r = 1 / r
        out["precipPeriods"] = [{"fromYear": Y0 if early else b, "toYear": b - 1 if early else Y0 + NY - 1, "monthlyRatio": [round(float(x), 2) for x in r],
                                 "gaugeYears": min(u["gaugeYears"][0 if early else 1] for u in used)}]
        out["driftGauges"] = used
        out["_rainRef"] = ref(used[0]["stationId"], anchor, {}, sum(used[0]["gaugeYears"]))
    temp = plan.get("temperature")
    if temp:
        vs = [station(s)[1] for s in temp["stations"]]
        v = vs[0]
        for w in vs[1:]:
            v = np.where(np.isnan(v), w, v)
        yearly = []
        for j in (1, 2):
            d = v[j, :, :365] - g[j]
            few = (~np.isnan(d)).sum(1) < 200
            with np.errstate(all="ignore"):
                x = np.array([np.nan if few[y] else np.nanmean(d[y]) for y in range(NY)])
            yearly.append(x)
        b = temp.get("breakYear") or best_break(yearly)
        out["tempPeriods"] = []
        for start, end in [(Y0, Y0 + NY - 1)] if temp.get("whole") else [(Y0, b - 1), (b, Y0 + NY - 1)]:
            years = range(start - Y0, end - Y0 + 1)
            (dx, n1), (dn, n2) = deltas(v, g, 1, years), deltas(v, g, 2, years)
            if min(n1, n2) < MIN_PAIRED_DAYS:
                raise SystemExit(f"{place}: temperature {start}-{end} has only {min(n1, n2)} paired days in a month")
            if temp.get("nightsOnly"):
                dx = [0.0] * 12
            out["tempPeriods"].append({"fromYear": start, "toYear": end, "tmaxDeltaC": [round(x, 1) for x in dx],
                                       "tminDeltaC": [round(x, 1) for x in dn], "pairedDaysMin": min(n1, n2)})
        usable = int(sum((~np.isnan(v[1, y] * v[2, y])).sum() >= 300 for y in range(NY)))
        out["_tempRef"] = ref(temp["stations"][0], anchor, temp.get("station", {}), usable)
    return out


def main():
    only = next((a.split("=")[1] for a in sys.argv if a.startswith("--ids=")), None)
    if "--ids" in sys.argv:
        only = sys.argv[sys.argv.index("--ids") + 1]
    plans = load(os.path.join(STATIONS, "grid-breaks.json"))["plans"]
    anchors = {a["id"]: a["climateAnchor"] for a in load(os.path.join(ROOT, "data/climate-v2/anchors.json"))["anchors"]}
    path = os.path.join(STATIONS, "station-bias.json")
    bias = load(path)
    for place, plan in plans.items():
        if only and place not in only.split(","):
            continue
        fitted = fit(place, plan, anchors[place])
        rain_ref, temp_ref = fitted.pop("_rainRef", None), fitted.pop("_tempRef", None)
        old = bias["corrections"].get(place, {})
        entry = {"station": temp_ref or (old["station"] if "tmaxDeltaC" in old and not temp_ref else rain_ref), "reason": plan["reason"]}
        if rain_ref and rain_ref["stationId"] != entry["station"]["stationId"]:
            entry["precipStation"] = rain_ref
        if "tmaxDeltaC" in old and not temp_ref:
            entry["tmaxDeltaC"], entry["tminDeltaC"] = old["tmaxDeltaC"], old["tminDeltaC"]
        entry.update(fitted)
        entry.update({k: plan[k] for k in ("precipDoubt", "tempDoubt") if k in plan})
        bias["corrections"][place] = entry
        print(f"PERIOD {place} | {json.dumps({k: v for k, v in entry.items() if k not in ('reason',)}, ensure_ascii=False)}")
    if "--write" in sys.argv:
        io.open(path, "w", encoding="utf8").write(json.dumps(bias, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
