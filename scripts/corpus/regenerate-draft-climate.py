"""Regenerate draft places' climate records, or compare them with nearby stations, without promoting them.

    python3 -I scripts/corpus/regenerate-draft-climate.py <id> [<id> ...]
    python3 -I scripts/corpus/regenerate-draft-climate.py --bias-radius 1.5 <id> [<id> ...]
    python3 -I scripts/corpus/regenerate-draft-climate.py --fetch <id> [<id> ...]

--fetch first deletes those drafts' cached Daymet years (.cache/daymet/<id>) and
downloads them again for the anchor's current coordinates: use it after moving a
draft's anchor in drafts/anchors.json (Stowe, round 17).

Draft climate records (data/corpus/drafts/climate-records.json) are what writers
and checkers read through datasheet.ts, so a station correction must be right
before a place is written (Paso Robles, round 13; Juneau, round 14). This merges
the drafts' anchors and station entries into the atlas inputs exactly as
promote.ts does, then either

  * runs scripts/climate-data/station-bias.ts for those ids (--bias-radius) and
    prints its summary lines, or
  * runs scripts/climate-data/generate.ts and copies the drafts' regenerated
    records back into drafts/climate-records.json,

and finally restores every atlas climate file from git, checking that they are
byte-for-byte what they were. The atlas climate files must have no uncommitted
changes when it starts. Edit a draft's correction in drafts/station-entries.json
first, then run it without --bias-radius.
"""
import io
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
ATLAS_PATHS = ["data/climate-v2", "src/data/generated/climate-v2"]
DRAFTS = "data/corpus/drafts"
STATION_FILES = [("station-bias", "corrections", 1), ("station-map", "stations", 2), ("reviewed-exceptions", "exceptions", 2)]


def run(cmd, **kw):
    try:
        return subprocess.run(cmd, cwd=ROOT, check=True, text=True, **kw)
    except subprocess.CalledProcessError as e:
        sys.stderr.write((e.stdout or "")[-4000:] + (e.stderr or "")[-4000:])
        raise


def read(rel):
    return json.load(io.open(os.path.join(ROOT, rel), encoding="utf8"))


def write(rel, value, indent):
    io.open(os.path.join(ROOT, rel), "w", encoding="utf8").write(json.dumps(value, ensure_ascii=False, indent=indent) + "\n")


def atlas_clean():
    return subprocess.run(["git", "diff", "--quiet", "--", *ATLAS_PATHS], cwd=ROOT).returncode == 0 and not subprocess.run(
        ["git", "ls-files", "--others", "--exclude-standard", "--", *ATLAS_PATHS], cwd=ROOT, capture_output=True, text=True
    ).stdout.strip()


def main():
    args = sys.argv[1:]
    radius = None
    if "--bias-radius" in args:
        i = args.index("--bias-radius")
        radius = args[i + 1]
        args = args[:i] + args[i + 2:]
    fetch = "--fetch" in args
    args = [a for a in args if a != "--fetch"]
    ids = args
    if not ids:
        sys.exit(__doc__)
    if not atlas_clean():
        sys.exit("regenerate-draft-climate: the atlas climate files have uncommitted changes; commit or restore them first")

    draft_anchors = read(f"{DRAFTS}/anchors.json")["anchors"]
    draft_stations = read(f"{DRAFTS}/station-entries.json")
    anchors = read("data/climate-v2/anchors.json")
    stations = {name: read(f"data/climate-v2/stations/{name}.json") for name, _, _ in STATION_FILES}
    promoted = {a["id"] for a in anchors["anchors"]}
    for pid in ids:
        anchor = next((a for a in draft_anchors if a["id"] == pid), None)
        if not anchor:
            sys.exit(f"{pid}: no draft anchor")
        if pid in promoted:
            sys.exit(f"{pid}: already in the atlas; this tool is for drafts only")
        anchors["anchors"].append(anchor)
        for name, key, _ in STATION_FILES:
            entry = draft_stations.get(name, {}).get(pid)
            if entry is not None:
                stations[name][key][pid] = entry
    anchors["count"] = len(anchors["anchors"])
    try:
        write("data/climate-v2/anchors.json", anchors, 2)
        for name, key, indent in STATION_FILES:
            write(f"data/climate-v2/stations/{name}.json", stations[name], indent)
        if fetch:
            for pid in ids:
                shutil.rmtree(os.path.join(ROOT, ".cache", "daymet", pid), ignore_errors=True)
            run(["npx", "tsx", "scripts/climate-data/fetch-daymet.ts", "--through=2025", "--concurrency=2"], capture_output=True)
        if radius is not None:
            out = run(["npx", "tsx", "scripts/climate-data/station-bias.ts", "--ids", ",".join(ids), "--radius-km", radius],
                      env={**os.environ, "TERRACLIMA_HTTP": os.environ.get("TERRACLIMA_HTTP", "curl")}, capture_output=True).stdout
            print("\n".join(line for line in out.splitlines() if line.startswith("BIAS")))
            diag = os.path.join(ROOT, "data/climate-v2/stations/station-bias-diagnostics.json")
            if os.path.exists(diag):
                for place in json.load(io.open(diag, encoding="utf8"))["places"]:
                    for c in place["candidates"]:
                        print(f"  {place['id']}: {c.get('stationId')} {c.get('name')} {c.get('distanceKm')} km dz {c.get('elevationDeltaM')} "
                              f"yrs {c.get('usableYears')} P×{c.get('annualPrecipRatio')} Tmax {c.get('tmaxDeltaC')} Tmin {c.get('tminDeltaC')}")
                os.remove(diag)
        else:
            run(["npx", "tsx", "scripts/climate-data/generate.ts"], capture_output=True)
            generated = read("src/data/generated/climate-v2/records.json")
            generated = generated if isinstance(generated, list) else list(generated.get("records", generated).values())
            fresh = {r["placeId"]: r for r in generated if r["placeId"] in ids}
            missing = [pid for pid in ids if pid not in fresh]
            if missing:
                sys.exit(f"regenerate-draft-climate: no record generated for {', '.join(missing)}")
            path = os.path.join(ROOT, f"{DRAFTS}/climate-records.json")
            records = json.load(io.open(path, encoding="utf8"))
            records = [fresh.get(r["placeId"], r) for r in records]
            io.open(path, "w", encoding="utf8").write(json.dumps(records, ensure_ascii=False, separators=(",", ":")) + "\n")
            for pid in ids:
                per = fresh[pid]["periods"]["rolling-1996-2025"]
                print(f"{pid}: {fresh[pid]['validation']['status']}; annual precip {per.get('annualPrecipMm')} mm; "
                      f"Jan {per['tempHighC'][0]}/{per['tempLowC'][0]} °C, Jul {per['tempHighC'][6]}/{per['tempLowC'][6]} °C")
    finally:
        run(["git", "checkout", "--", *ATLAS_PATHS])
        subprocess.run(["git", "clean", "-fdq", "--", *ATLAS_PATHS], cwd=ROOT)
        if not atlas_clean():
            sys.exit("regenerate-draft-climate: atlas climate files were NOT restored cleanly; check git status")


main()
