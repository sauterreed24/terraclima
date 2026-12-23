"""Fit station corrections for places whose Daymet grid breaks part-way through the record.

    python3 -I scripts/climate-data/period-bias.py [--ids a,b] [--write]
    python3 -I scripts/climate-data/period-bias.py --check [--write]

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

--check tests every corrected place against the other stations within 40 km (docs/CLIMATE-DATA-V2.md,
"Two checks on every correction") and, with --write, records the outcome in break-check.json:
  - single years in which the grid, or the place's own station, leaves its own level
  - whether the corrected record still steps at the break
  - whether its change since 1991-2020 agrees with the stations', so that a later move of the grid
    inside one correction period is caught as well
"stepFromNeighbours" plans keep the station's level but take the size of the step from those
stations; "excludeYears" leaves faulty station years out; gridFaultYears leaves faulty grid years out
of the fit here and out of the published temperatures in generate.ts.

Needs numpy, the Daymet cache, and network access on the first run: SMN daily files (preferred, they
run to the present) go to .cache/smn, GHCN-Daily files to .cache/ghcnd/by-station, and NOAA's daily
summaries of airport reports (ids starting GSOD; temperature only) to .cache/gsod.
"""
import csv
import datetime as dt
import functools
import gzip
import io
import json
import math
import os
import re
import subprocess
import sys
import warnings

import numpy as np

warnings.filterwarnings("ignore", category=RuntimeWarning)  # means and medians over years without data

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
NEIGHBOUR_KM = 40
MIN_NEIGHBOURS = 3
STEP_C = 1.0       # a remaining step this large is reported
STEP_RAIN = 0.15
CHANGE_C = 0.3     # an error this large in the change since 1991-2020 is reported
YEAR_FAULT_C = 4.0  # a year this far from the median of the six years either side is reported
SUMMER, WINTER = [5, 6, 7], [11, 0, 1]
SEASONS = [WINTER, [2, 3, 4], SUMMER, [8, 9, 10]]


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


@functools.lru_cache(None)
def catalogue():
    """[(id, lat, lon, elevation)] of the stations a check may use: every Mexican climate station, and
    US and Canadian ones that report temperature on both sides of 2013."""
    span = {}
    for line in io.open(fetch("https://www.ncei.noaa.gov/pub/data/ghcn/daily/ghcnd-inventory.txt",
                              os.path.join(ROOT, ".cache/ghcnd/ghcnd-inventory.txt")), encoding="utf8"):
        if line[31:35] == "TMAX":
            span[line[:11]] = int(line[36:40]), int(line[41:45])
    out = []
    for line in io.open(fetch("https://www.ncei.noaa.gov/pub/data/ghcn/daily/ghcnd-stations.txt",
                              os.path.join(ROOT, ".cache/ghcnd/ghcnd-stations.txt")), encoding="utf8"):
        sid = line[:11]
        a, b = span.get(sid, (0, 0))
        if (sid.startswith("MXN") and 1 <= int(sid[-5:-3]) <= 32) or (sid[:2] in ("US", "CA") and a <= 2015 and b >= 2005 and b - a >= 8):
            out.append((sid, float(line[12:20]), float(line[21:30]), float(line[31:37])))
    return out


def monthly(v):
    """Rain totals and mean Tmax/Tmin by year and month; NaN where too few days."""
    out = np.full((3, NY, 12), np.nan)
    for y in range(NY):
        for m in range(12):
            days = np.where(MONTH[y] == m)[0]
            for j in range(3):
                a = v[j, y, days]
                ok = ~np.isnan(a)
                if ok.sum() >= (MIN_DAYS_IN_MONTH if j == 0 else 20):
                    out[j, y, m] = a[ok].mean() * (len(days) if j == 0 else 1)
    return out


@functools.lru_cache(None)
def station_months(sid):
    return monthly(station(sid)[1])


def neighbours(anchor, own):
    """Monthly records of the other stations within 40 km."""
    out = {}
    for sid, lat, lon, _ in catalogue():
        if sid in own or abs(lat - anchor["lat"]) > 0.5 or km(anchor["lat"], anchor["lon"], lat, lon) > NEIGHBOUR_KM:
            continue
        try:
            out[sid] = station_months(sid)
        except subprocess.CalledProcessError:
            print(f"no file for {sid}", file=sys.stderr)
    return out


def monthly_step(x, n, b, least=4):
    """After-minus-before change of x minus n in each month (index b is the first later year)."""
    d = x - n
    if min((~np.isnan(d[:b])).sum(0).min(), (~np.isnan(d[b:])).sum(0).min()) < least:
        return None
    return np.nanmean(d[b:], 0) - np.nanmean(d[:b], 0)


def rain_step(x, n, b, least=4):
    """Change of the x/n rain ratio at the break, as a fraction."""
    r = []
    for part in (slice(0, b), slice(b, NY)):
        ok = ~np.isnan(n[part]) & ~np.isnan(x[part])
        if ok.sum(0).min() < least:
            return None
        r.append(np.nanmean(np.where(ok, x[part], np.nan), 0).sum() / np.nanmean(np.where(ok, n[part], np.nan), 0).sum())
    return r[1] / r[0] - 1


def year_departures(d):
    """Each year of a [years, ...] difference against the median of the six years either side."""
    out = np.full(d.shape, np.nan)
    for y in range(NY):
        w = d[max(0, y - 6):y + 7].copy()
        w[min(y, 6)] = np.nan
        with np.errstate(all="ignore"):
            out[y] = np.where((~np.isnan(w)).sum(0) >= 4, d[y] - np.nanmedian(w, 0), np.nan)
    return out


def seasonal(a):
    """[years, year mean + 4 seasons] of a monthly record's anomalies; 6 of 12 or 2 of 3 months needed."""
    a = a - np.nanmean(a, 0)
    cols = []
    for months, least in [(range(12), 6)] + [(s, 2) for s in SEASONS]:
        part = a[:, list(months)]
        cols.append(np.where((~np.isnan(part)).sum(1) >= least, np.nanmean(part, 1), np.nan))
    return np.array(cols).T


def corrected_months(g, c):
    """The grid's monthly record with a station-bias.json entry applied."""
    out = monthly(g)
    whole = [{"fromYear": Y0, "toYear": Y0 + NY - 1, "tmaxDeltaC": c["tmaxDeltaC"], "tminDeltaC": c["tminDeltaC"]}] if "tmaxDeltaC" in c else []
    for p in c.get("tempPeriods", whole):
        s = slice(p["fromYear"] - Y0, p["toYear"] - Y0 + 1)
        out[1, s] += np.array(p["tmaxDeltaC"])
        out[2, s] += np.array(p["tminDeltaC"])
    single = [{"fromYear": c.get("precipFromYear", Y0), "toYear": Y0 + NY - 1, "monthlyRatio": [c["precipRatio"]] * 12}] if "precipRatio" in c else []
    for p in c.get("precipPeriods", single):
        out[0, p["fromYear"] - Y0:p["toYear"] - Y0 + 1] *= np.array(p["monthlyRatio"])
    return out


def check(place, plan, c, anchor, bad_years):
    g = grid(place)
    g[1:, bad_years] = np.nan
    raw, fixed = monthly(g), corrected_months(g, c)
    temp, rain = plan.get("temperature", {}), plan.get("rain", {})
    own = temp.get("stations") or ([c["station"]["stationId"]] if "tmaxDeltaC" in c else [])
    s = np.full((3, NY, 12), np.nan)
    for sid in own:
        s = np.where(np.isnan(s), station_months(sid), s)
    s[1:, [y - Y0 for y in temp.get("excludeYears", [])]] = np.nan
    near = neighbours(anchor, own)
    out = {}

    faults = []
    for j, name in ((1, "tmax"), (2, "tmin")):
        if j == 1 and temp.get("nightsOnly"):
            continue
        x, me = seasonal(fixed[j]), seasonal(s[j])
        sets = [seasonal(n[j]) for n in near.values()] or [np.full((NY, 5), np.nan)]
        from_grid = np.array([year_departures(x - n) for n in sets])
        from_own = np.array([year_departures(me - n) for n in sets])
        mine = year_departures(x - me)
        for kind, d in (("grid", from_grid), ("station", from_own)):
            mid, count = np.nan_to_num(np.nanmedian(d, 0)), (~np.isnan(d)).sum(0)
            for y in range(NY):
                # A grid year is judged on the whole year (it leaves the averages), a station year on any season.
                # The place's own station can stand in for missing neighbours when the grid is on trial.
                if kind == "grid":
                    enough = count[y, 0] >= MIN_NEIGHBOURS or (count[y, 0] >= 1 and abs(mine[y, 0]) >= YEAR_FAULT_C)
                    hit = [0] if enough and abs(mid[y, 0]) >= YEAR_FAULT_C else []
                else:
                    hit = [k for k in range(5) if count[y, k] >= MIN_NEIGHBOURS and abs(mid[y, k]) >= YEAR_FAULT_C and abs(mine[y, k]) >= YEAR_FAULT_C - 1]
                if hit:
                    k = max(hit, key=lambda q: abs(mid[y, q]))
                    faults.append({"year": Y0 + y, "of": kind, "element": name, "departureC": round(float(mid[y, k]), 1), "stations": int(count[y, k])})
    if faults:
        out["faultYears"] = faults

    periods = c.get("tempPeriods", [])
    b = (periods[1]["fromYear"] if len(periods) > 1 else 2013) - Y0
    if anchor["country"] == "Mexico":  # the others have no common break, and one correction for the whole record cannot make one
        steps = {}
        for j, months, name in ((1, SUMMER, "summerHighC"), (2, WINTER, "winterLowC")):
            pairs = [(monthly_step(raw[j], n[j], b), monthly_step(fixed[j], n[j], b)) for n in near.values()]
            pairs = [(p[months].mean(), q[months].mean()) for p, q in pairs if p is not None]
            if pairs:
                p = np.median(np.array(pairs), 0)
                steps[name] = {"grid": round(float(p[0]), 1), "corrected": round(float(p[1]), 1), "stations": len(pairs)}
        out["temperatureStep"] = {"year": Y0 + b, **steps}
    if len(periods) > 1:
        errors = {}
        for j, months, field in ((1, SUMMER, "jjaHighDeltaC"), (2, [0], "janLowDeltaC")):
            mine = change_error(fixed[j], s[j], months)
            others = [e for e in (change_error(fixed[j], n[j], months) for n in near.values()) if e is not None]
            errors[field] = {"ownStation": None if mine is None else round(mine, 2),
                             "neighbours": round(float(np.median(others)), 2) if others else None, "stations": len(others)}
        out["changeError"] = errors
    rains = c.get("precipPeriods", [])
    if anchor["country"] == "Mexico" or rains:
        b = (rains[1]["fromYear"] if len(rains) > 1 else rains[0]["fromYear"] if rains and rains[0]["fromYear"] > Y0
             else rains[0]["toYear"] + 1 if rains and rains[0]["toYear"] < Y0 + NY - 1 else 2013) - Y0
        gauges = {x for q in rain.get("stations", []) for x in ([q] if isinstance(q, str) else q)} if rain.get("method") != "drift" else set()
        pairs = [(rain_step(raw[0], n[0], b), rain_step(fixed[0], n[0], b)) for sid, n in neighbours(anchor, gauges).items()]
        pairs = [q for q in pairs if q[0] is not None]
        if pairs:
            p = np.median(np.array(pairs), 0) * 100
            out["rainStep"] = {"year": Y0 + b, "gridPct": round(float(p[0])), "correctedPct": round(float(p[1])), "stations": len(pairs)}
    return out


def change_error(x, n, months, least=3):
    """How far x overstates the change from 1991-2020 to 1996-2025 against n. The two periods differ only
    in 1991-1995 and 2021-2025, so the change is a sixth of the difference between those five-year means."""
    d = (x - n)[:, months]
    first, last = d[:5], d[-5:]
    if min((~np.isnan(first)).sum(0).min(), (~np.isnan(last)).sum(0).min()) < least:
        return None
    return float((np.nanmean(last, 0) - np.nanmean(first, 0)).mean() / 6)


def flagged_steps(c):
    """recentShift fields that the check leaves in doubt."""
    t, r = c.get("temperatureStep", {}), c.get("rainStep", {})
    out = [f for f, k in (("jjaHighDeltaC", "summerHighC"), ("janLowDeltaC", "winterLowC"))
           if t.get(k, {}).get("stations", 0) >= MIN_NEIGHBOURS and abs(t[k]["corrected"]) >= STEP_C]
    # The place's own station contradicts the change and no neighbour takes the record's side, or a
    # correction in two periods has no neighbour at all to test it.
    untested = "changeError" in c and not any(k in t for k in ("summerHighC", "winterLowC"))
    for f, e in c.get("changeError", {}).items():
        own, near = e["ownStation"], e["neighbours"]
        wrong = own is not None and abs(own) >= CHANGE_C and (near is None or own * near > 0)
        if (wrong or untested) and f not in out:
            out.append(f)
    if r.get("stations", 0) >= MIN_NEIGHBOURS and abs(r["correctedPct"]) > 100 * STEP_RAIN:
        out.append("annualPrecipDeltaPct")
    return out


def neighbour_step(g, near, j, b):
    """Twelve steps the grid makes against the stations around the place: medians, smoothed over three months."""
    x = monthly(g)[j]
    steps = [s for s in (monthly_step(x, n[j], b) for n in near.values()) if s is not None]
    if len(steps) < 4:
        raise SystemExit(f"only {len(steps)} stations can size the step")
    m = np.median(np.array(steps), 0)
    return (np.roll(m, 1) + m + np.roll(m, -1)) / 3, len(steps)


def fit(place, plan, anchor, bad_years):
    g = grid(place)
    g[1:, bad_years] = np.nan
    out = {}
    rain = plan.get("rain")
    if rain and rain["method"] == "gauge":
        periods = []
        used = 0
        sids = rain["stations"]
        s = q = None
        for sid in sids:  # a list means successive gauges on the same site or lake
            v = station(sid)[1]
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
        v[1:, [y - Y0 for y in temp.get("excludeYears", [])]] = np.nan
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
        for name in temp.get("oneLevel", []) + temp.get("stepFromNeighbours", []):
            # The station gives the level over the whole record; what changes at the break is nothing, or
            # what the stations around it show.
            j = ("tmax", "tmin").index(name) + 1
            d = v[j, :, :365] - g[j]
            size = np.zeros(12)
            if name in temp.get("stepFromNeighbours", []):
                near = neighbours(anchor, [])
                near[temp["stations"][0]] = monthly(v)
                size, count = neighbour_step(g, near, j, b - Y0)
                out["tempStepStations"] = {**out.get("tempStepStations", {}), name: count}
            for m in range(12):
                x = d[MONTH == m].reshape(-1)
                late = np.repeat(np.arange(NY) >= b - Y0, (MONTH == m).sum(1))
                keep = ~np.isnan(x)
                before = float((x[keep] + size[m] * late[keep]).mean())
                out["tempPeriods"][0][name + "DeltaC"][m] = round(before, 1)
                out["tempPeriods"][1][name + "DeltaC"][m] = round(before - size[m], 1)
        usable = int(sum((~np.isnan(v[1, y] * v[2, y])).sum() >= 300 for y in range(NY)))
        out["_tempRef"] = ref(temp["stations"][0], anchor, temp.get("station", {}), usable)
    return out


def main():
    only = next((a.split("=")[1] for a in sys.argv if a.startswith("--ids=")), None)
    if "--ids" in sys.argv:
        only = sys.argv[sys.argv.index("--ids") + 1]
    reviewed = load(os.path.join(STATIONS, "grid-breaks.json"))
    plans = reviewed["plans"]
    bad = lambda place: [y - Y0 for y in reviewed["gridFaultYears"].get(place, {}).get("years", [])]
    anchors = {a["id"]: {**a["climateAnchor"], "country": a["country"]} for a in load(os.path.join(ROOT, "data/climate-v2/anchors.json"))["anchors"]}
    path = os.path.join(STATIONS, "station-bias.json")
    bias = load(path)
    if "--check" in sys.argv:
        result = {}
        for place, c in bias["corrections"].items():
            if not only or place in only.split(","):
                r = check(place, plans.get(place, {}), c, anchors[place], bad(place))
                doubt = flagged_steps(r)
                if doubt:
                    r["doubtful"] = doubt
                if r:
                    result[place] = r
                    print(f"CHECK {place} | {json.dumps(r)}")
        if "--write" in sys.argv:
            text = ",\n".join(f" {json.dumps(k)}: {json.dumps(v)}" for k, v in result.items())
            io.open(os.path.join(STATIONS, "break-check.json"), "w", encoding="utf8").write("{\n" + text + "\n}\n")
        return
    for place, plan in plans.items():
        if only and place not in only.split(","):
            continue
        fitted = fit(place, plan, anchors[place], bad(place))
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
