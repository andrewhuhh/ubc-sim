"""Offline agreement with all available roof profiles, before filtering by height."""

import json
from statistics import mean, median

from buildings import ASSET, ROOT


def main():
    campus = json.loads((ROOT / "data/campus.json").read_bytes())
    rows = json.loads(ASSET.read_bytes())
    profiles = json.loads((ROOT / "data/roof-survey.json").read_bytes())["profiles"]
    pairs = []
    for b in campus["buildings"]:
        p = b["p"]
        row = rows.get(str(b["id"]))
        if not row or not row["applyHeight"] or b.get("a") == "parking":
            continue
        if row["anchor"] != [*p[:2], len(p)] or row["gameName"] != b.get("n", ""):
            continue
        profile = profiles.get(f"{b['id']}@{p[0]:g},{p[1]:g}")
        if profile:
            pairs.append((b["H"], row["height"], profile["top"], profile["source"]))
    if not pairs:
        raise ValueError("No common survey coverage")
    result = {"pairs": len(pairs), "sourcePatches": len({p[3] for p in pairs})}
    for i, label in enumerate(("rawGame", "ubcHeight")):
        errors = [abs(p[i] - p[2]) for p in pairs]
        result[label] = dict(meanAbsoluteDifferenceM=round(mean(errors), 3),
                             medianAbsoluteDifferenceM=round(median(errors), 3),
                             below3m=sum(e < 3 for e in errors))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
