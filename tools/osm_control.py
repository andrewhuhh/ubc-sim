"""The road-control layer of build_campus_data.py: one-way, lanes and speed limits on roads, and the control nodes
(traffic signals, stop and give-way signs, crossings) as `ctl` in campus.json. The schema is in docs/OSM-COVERAGE.md.

- road_attrs(tags): o (1 one-way along the line, -1 against it), l lanes, v maxspeed in km/h, c cycle lanes [left, right]
  of the line (1 painted lane, 2 shared lane), tf and tb turn arrows per lane from the left (1 left, 2 through, 4 right,
  summed) forward and backward, bl [lane count, bus lane indices from the left] on one-ways, pk the sides of a one-way
  with a parking lane (1 or 2).
- carriageway(class_w, attrs): the width a road is drawn: its class width, narrowed on a one-way to what its lanes,
  painted bike lanes and parking lanes take.
- road_control(elements, project, inside, widths): signal junctions with their legs, pedestrian signals, stops,
  give-ways and crossings, in world metres and headed by the direction of the traffic they control.
"""

import math
import re
from collections import defaultdict

SIGNAL_REACH = 60
CLUSTER = 30
LEG_OUT = 12
SIGN_REACH = 30
CYCLE = {"lane": 1, "shared_lane": 2}
TURN = {"left": 1, "slight_left": 1, "sharp_left": 1, "through": 2, "right": 4, "slight_right": 4, "sharp_right": 4}
CALMING = {"hump": 1, "bump": 1, "cushion": 1, "table": 2}
PARKING_LANE = {"lane", "street_side", "on_kerb", "half_on_kerb", "parallel", "diagonal", "perpendicular", "marked", "yes", "painted_area_only"}
# A one-way's carriageway: LANE m a lane (bus lanes among them), GUTTER m of gutters and kerb margin, BIKE m a painted
# bike lane and PARK m a parking lane. OSM maps a divided road as two one-way ways, so the class width (a two-way road's)
# drawn on each half covered the median and the sidewalks.
LANE, GUTTER, BIKE, PARK = 3.4, 1.0, 1.8, 2.4
MARKINGS = {"no": 0, "zebra": 1, "lines": 2, "yes": 2, "ladder": 3, "ladder:skewed": 3, "surface": 4}


def road_attrs(tags):
    out = {}
    one = tags.get("oneway")
    if one in ("yes", "true", "1") or (tags.get("junction") in ("roundabout", "circular") and one != "no"):
        out["o"] = 1
    elif one == "-1":
        out["o"] = -1
    if out.get("o"):
        sides = {s for s in ("left", "right") for k in (s, "both") if (tags.get(f"parking:{k}") or tags.get(f"parking:lane:{k}")) in PARKING_LANE}
        if sides:
            out["pk"] = len(sides)
    try:
        lanes = int(float((tags.get("lanes") or "").split(";")[0]))
        if 0 < lanes < 9:
            out["l"] = lanes
    except ValueError:
        pass
    m = re.match(r"^\s*(\d+)\s*(mph)?", tags.get("maxspeed") or "")
    if m:
        out["v"] = round(int(m.group(1)) * (1.609 if m.group(2) else 1))
    plain = CYCLE.get(tags.get("cycleway"), 0)
    left = CYCLE.get(tags.get("cycleway:left") or tags.get("cycleway:both"), 0 if out.get("o", 0) > 0 else plain)
    right = CYCLE.get(tags.get("cycleway:right") or tags.get("cycleway:both"), 0 if out.get("o", 0) < 0 else plain)
    if left or right:
        out["c"] = [left, right]
    turns = lambda v: [sum({TURN.get(p, 0) for p in lane.split(";")}) for lane in v.split("|")] if v else []
    fwd = turns(tags.get("turn:lanes:forward") or (tags.get("turn:lanes") if out.get("o") == 1 else None))
    back = turns(tags.get("turn:lanes:backward"))
    if any(fwd):
        out["tf"] = fwd
    if any(back):
        out["tb"] = back
    bus = (tags.get("bus:lanes") if out.get("o") == 1 else None) or ""
    if "designated" in bus:
        out["bl"] = [len(bus.split("|"))] + [i for i, v in enumerate(bus.split("|")) if v == "designated"]
    return out


def carriageway(class_w, attrs):
    """(w, cw): the drawn width and, when it is narrower, the class width it replaces (None when unchanged)."""
    if not attrs.get("o"):
        return class_w, None
    lanes = max(attrs.get("l") or 1, (attrs.get("bl") or [0])[0])
    w = round(lanes * LANE + GUTTER + BIKE * sum(k == 1 for k in attrs.get("c", [])) + PARK * attrs.get("pk", 0), 1)
    return (w, class_w) if w < class_w - 0.5 else (class_w, None)


def markings(tags):
    """0 none, 1 zebra, 2 two lines, 3 ladder (zebra between lines), 4 coloured surface, 5 dashed lines."""
    mk = (tags.get("crossing:markings") or "").split(";")[0]
    if mk.startswith("dashes"):
        return 5
    if mk in MARKINGS:
        return MARKINGS[mk]
    kind = tags.get("crossing")
    if kind == "unmarked":
        return 0
    if kind == "zebra" or tags.get("crossing_ref") == "zebra":
        return 1
    return 2


def unit(dx, dz):
    n = math.hypot(dx, dz) or 1
    return dx / n, dz / n


def r1(v):
    return round(v, 1)


def r2(v):
    return round(v, 2)


def road_control(elements, project, inside, widths):
    pos, ways = {}, []
    for el in elements:
        t = el.get("tags", {})
        if el["type"] != "way" or t.get("highway") not in widths or not el.get("geometry") or not el.get("nodes"):
            continue
        if t.get("tunnel") in ("yes", "building_passage") or t.get("area") == "yes":
            continue
        pts = [project(g["lat"], g["lon"]) for g in el["geometry"]]
        attrs = road_attrs(t)
        ways.append({"n": el["nodes"], "p": pts, "w": carriageway(widths[t["highway"]], attrs)[0], "cw": widths[t["highway"]], "o": attrs.get("o", 0)})
        for n, p in zip(el["nodes"], pts):
            pos[n] = p

    use, nbr, on = defaultdict(int), defaultdict(list), defaultdict(list)
    for wi, w in enumerate(ways):
        ns = w["n"]
        for k, n in enumerate(ns):
            use[n] += 1 if k in (0, len(ns) - 1) else 2
            on[n].append((wi, k))
            if k:
                a, b = ns[k - 1], n
                d = math.dist(pos[a], pos[b])
                if d > 0.01:
                    nbr[a].append((b, d, wi, 1))
                    nbr[b].append((a, d, wi, -1))
    junction = {n for n, c in use.items() if c >= 3}

    def tangent(n):
        wi, k = on[n][0]
        p = ways[wi]["p"]
        a, b = p[max(0, k - 1)], p[min(len(p) - 1, k + 1)]
        return unit(b[0] - a[0], b[1] - a[1]), wi

    def walk(n, h, reach):
        """Follow the road from node n along heading h to the next junction within reach: (junction, metres) or None."""
        prev, cur, dist = None, n, 0.0
        while dist < reach:
            opts = [e for e in nbr[cur] if e[0] != prev]
            if not opts:
                return None
            if prev is None:
                score = lambda e: (pos[e[0]][0] - pos[cur][0]) * h[0] + (pos[e[0]][1] - pos[cur][1]) * h[1]
                e = max(opts, key=score)
                if score(e) <= 0.3 * e[1]:
                    return None
            else:
                e = opts[0]
            prev, cur, dist = cur, e[0], dist + e[1]
            if cur in junction:
                return cur, dist
        return None

    def heading(n, tags):
        """Direction of the traffic a node controls: by its direction tag, else towards the nearer junction."""
        t, _ = tangent(n)
        d = tags.get("direction") or tags.get("traffic_signals:direction")
        if d == "forward":
            return t
        if d == "backward":
            return (-t[0], -t[1])
        fw, bw = walk(n, t, 80), walk(n, (-t[0], -t[1]), 80)
        if bw and (not fw or bw[1] < fw[1]):
            return (-t[0], -t[1])
        return t

    def legs(js):
        """Roads leaving a group of junction nodes: anchor x, z, outward direction, width, 1 if traffic comes in on it, and
        the road's class width where it is drawn narrower."""
        out = []
        for j in js:
            for m, d0, wi, sense in nbr[j]:
                prev, cur, dist = j, m, d0
                while dist < LEG_OUT and cur not in junction:
                    nxt = [e for e in nbr[cur] if e[0] != prev]
                    if not nxt:
                        break
                    prev, cur, dist = cur, nxt[0][0], dist + nxt[0][1]
                if cur in js:
                    continue
                w = ways[wi]
                u = unit(pos[cur][0] - pos[j][0], pos[cur][1] - pos[j][1])
                out.append([r1(pos[j][0]), r1(pos[j][1]), r2(u[0]), r2(u[1]), w["w"], 0 if w["o"] == sense else 1] + ([w["cw"]] if w["cw"] > w["w"] else []))
        return out

    sig_j, peds, stops, gives, walks, calm = [], [], [], [], [], []
    for el in elements:
        n, t = el["id"], el.get("tags", {})
        if el["type"] != "node" or n not in pos or not inside(*pos[n]):
            continue
        hw = t.get("highway")
        if hw == "traffic_signals" and t.get("traffic_signals") not in ("hawk", "pedestrian", "crossing"):
            hit = (n, 0) if n in junction else walk(n, heading(n, t), SIGNAL_REACH)
            if hit:
                sig_j.append(hit[0])
                continue
        if hw == "traffic_signals" or t.get("crossing") in ("traffic_signals", "pedestrian_signals"):
            u, wi = tangent(n)
            peds.append([r1(pos[n][0]), r1(pos[n][1]), r2(u[0]), r2(u[1]), ways[wi]["w"]])
        if hw == "crossing" or "crossing" in t:
            u, wi = tangent(n)
            walks.append([r1(pos[n][0]), r1(pos[n][1]), r2(u[0]), r2(u[1]), ways[wi]["w"], markings(t)])
        if t.get("traffic_calming") in CALMING:
            u, wi = tangent(n)
            calm.append([r1(pos[n][0]), r1(pos[n][1]), r2(u[0]), r2(u[1]), ways[wi]["w"], CALMING[t["traffic_calming"]]])
        if hw in ("stop", "give_way"):
            dest, extra = (stops, [1 if t.get("stop") == "all" else 0]) if hw == "stop" else (gives, [])
            if n in junction and not t.get("direction"):
                for ax, az, ux, uz, w, inbound, *_ in legs({n}):
                    if inbound:
                        dest.append([r1(ax + ux * 6), r1(az + uz * 6), -ux, -uz] + extra)
                continue
            h = heading(n, t)
            dest.append([r1(pos[n][0]), r1(pos[n][1]), r2(h[0]), r2(h[1])] + extra)

    speeds = []
    for el in elements:
        t = el.get("tags", {})
        m = re.match(r"^\d+$", t.get("maxspeed") or "")
        if el["type"] != "node" or t.get("traffic_sign") != "maxspeed" or not m:
            continue
        n, p = el["id"], project(el["lat"], el["lon"])
        if not inside(*p):
            continue
        if n in pos:
            foot, h = pos[n], heading(n, t)
        else:
            best = None
            for w in ways:
                for a, b in zip(w["p"], w["p"][1:]):
                    dx, dz = b[0] - a[0], b[1] - a[1]
                    s = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz or 1)))
                    q = (a[0] + dx * s, a[1] + dz * s)
                    if best is None or math.dist(p, q) < best[0]:
                        best = (math.dist(p, q), q, unit(dx, dz))
            if not best or best[0] > SIGN_REACH:
                continue
            _, foot, u = best
            side = (p[0] - foot[0]) * -u[1] + (p[1] - foot[1]) * u[0]
            h = u if side >= 0 else (-u[0], -u[1])
        speeds.append([r1(foot[0]), r1(foot[1]), r2(h[0]), r2(h[1]), int(t["maxspeed"])])

    groups = []
    for j in sorted(set(sig_j)):
        home = [g for g in groups if any(math.dist(pos[j], pos[k]) < CLUSTER for k in g)]
        merged = {j}.union(*home)
        groups = [g for g in groups if g not in home] + [merged]
    signals = []
    for g in sorted(groups, key=min):
        x = sum(pos[j][0] for j in g) / len(g)
        z = sum(pos[j][1] for j in g) / len(g)
        signals.append({"x": r1(x), "z": r1(z), "id": min(g) % 99991, "legs": legs(g)})
    return {
        "sig": signals,
        "ped": [v for row in peds for v in row],
        "stop": [v for row in stops for v in row],
        "give": [v for row in gives for v in row],
        "walk": [v for row in walks for v in row],
        "calm": [v for row in calm for v in row],
        "speed": [v for row in speeds for v in row],
    }
