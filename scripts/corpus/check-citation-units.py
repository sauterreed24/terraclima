#!/usr/bin/env python3
"""Fail when a citation note gives a US-unit figure (°F, in, ft, mi).

Citation notes are shown as written (the app does not convert them), and the
house rule is metric everywhere. Writers keep pasting station figures as
"84.47 in (about 2,146 mm)"; three rounds in a row caught them by hand
(rounds 26–28). Usage: python3 scripts/corpus/check-citation-units.py [ids...]
"""
import glob, json, re, sys

# A number followed by a US unit; "in" only when it is not "in 2020" / "in the".
PAT = re.compile(r"(?<![\w.])(\d[\d,]*(?:\.\d+)?)(?:–\d[\d,]*(?:\.\d+)?)? ?(°F|ft|feet|inches|miles|mi|acre-feet|acres|acre|in)\b(?! (?:the|a|an|which|its|their|this|that|January|February|March|April|May|June|July|August|September|October|November|December|winter|summer|spring|autumn|\d))")

def main(ids):
    bad = 0
    for f in sorted(glob.glob("data/corpus/places/*.json")):
        d = json.load(open(f)); pid = d["id"]
        if ids and pid not in ids: continue
        for i, c in enumerate(d.get("profile", {}).get("citations", [])):
            n = c.get("note") or ""
            for m in PAT.finditer(n):
                num = m.group(1).replace(",", "")
                if m.group(2) == "in" and len(num) == 4 and num.isdigit() and 1500 <= int(num) <= 2100:
                    continue  # "in 1934"
                bad += 1
                print(f"{pid} citations[{i}]: …{n[max(0, m.start() - 40):m.end() + 30]}…")
    # The research overlay's notes win over authored ones with the same URL
    # (mergeProfileExtras), so check what users actually see too (round 29, Codex).
    ov = json.load(open("src/data/generated/research/citations-overlay.json"))
    for pid, cites in (ov.get("byId", ov) if isinstance(ov, dict) else {}).items():
        if ids and pid not in ids: continue
        for i, c in enumerate(cites or []):
            n = c.get("note") or ""
            for m in PAT.finditer(n):
                num = m.group(1).replace(",", "")
                if m.group(2) == "in" and len(num) == 4 and num.isdigit() and 1500 <= int(num) <= 2100:
                    continue
                bad += 1
                print(f"{pid} research overlay[{i}]: …{n[max(0, m.start() - 40):m.end() + 30]}…")
    print(f"check-citation-units: {bad} US-unit figure(s) in citation notes")
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main(set(sys.argv[1:])))
