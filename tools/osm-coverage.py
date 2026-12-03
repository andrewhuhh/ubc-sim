"""OSM coverage audit: count what OpenStreetMap has in the playable bbox by tag family and what data/campus.json keeps.

Usage (from the repository root):
    python3 tools/osm-coverage.py --fetch              # download every tagged feature in the bbox to tools/osm-all.json
    python3 tools/osm-coverage.py [--before old.json]  # print the Markdown table for docs/OSM-COVERAGE.md
"""

import argparse
import json
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BBOX = "49.2405,-123.273,49.2825,-123.218"
SRC = ROOT / "tools" / "osm-all.json"

ART = {"sculpture", "statue", "installation", "artwork", "totem_pole", "attraction", "monument", "plaque", "stone", "bust", "mural", "relief"}


def tag(k, v=None):
    return lambda t: k in t and (v is None or t[k] == v or (isinstance(v, (set, tuple)) and t[k] in v))


def named(pred):
    return lambda t: bool(t.get("name")) and pred(t)


def building(t):
    return ("building" in t or "building:part" in t) and t.get("building") not in ("no", "construction", "ruins")


def furn(d, *kinds):
    return sum(len(d.get("furniture", {}).get(k, [])) // 4 for k in kinds)


def count(rows, key, pred=lambda x: True):
    return sum(1 for r in rows if key in r and pred(r))


def sites(d, *kinds):
    return sum(1 for s in d.get("sites", []) if s["t"] in kinds)


def areas_named(d, *kinds):
    return sum(1 for a in d["areas"] if a.get("n") and a["t"] in kinds)


def pois(d, *kinds):
    return sum(1 for p in d["pois"] if p["t"] in kinds)


def meta_all(d, key):
    return sum(1 for lst in ("buildings", "pois", "sites") for x in d.get(lst, []) if key in x)


ROAD_CLASSES = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street",
                "primary_link", "secondary_link", "tertiary_link"}


def ctl(d, key):
    return d.get("ctl", {}).get(key, [])


SURFACE_PLAIN = {"asphalt", "concrete", "paved", "concrete:plates"}

# (family, label, OSM predicate on tags, campus.json counter, where it lands / who owns the gap)
FAMILIES = [
    ("Named sites", "amenity=university / college", tag("amenity", {"university", "college"}),
     lambda d: sites(d, "campus", "college"), "sites (boundary, label, place); colleges that are buildings stay buildings"),
    ("Named sites", "amenity=research_institute", tag("amenity", "research_institute"),
     lambda d: sum(1 for s in d.get("sites", []) if s["k"] == "amenity=research_institute") + pois(d, "research"), "sites (areas) and pois t=research (field plots); ones inside buildings are skipped"),
    ("Named sites", "amenity=school / kindergarten / childcare", tag("amenity", {"school", "kindergarten", "childcare"}),
     lambda d: sites(d, "school"), "sites t=school when mapped as an area"),
    ("Named sites", "landuse=residential (named)", named(tag("landuse", "residential")),
     lambda d: sites(d, "residence"), "sites t=residence"),
    ("Named sites", "landuse=construction", tag("landuse", "construction"),
     lambda d: sites(d, "construction"), "ground as areas t=dirt before and now; named ones also sites t=construction with a generated layout"),
    ("Named sites", "landuse=farmland / allotments / farmyard", tag("landuse", {"farmland", "allotments", "farmyard"}),
     lambda d: sum(1 for a in d["areas"] if a["t"] == "farm"), "areas t=farm; named ones also sites t=farm or research"),
    ("Named sites", "landuse=commercial / retail / industrial / civic / religious", tag("landuse", {"commercial", "retail", "industrial", "civic", "religious"}),
     lambda d: sites(d, "commercial", "industrial", "civic", "worship"), "sites (named only); unnamed ones carry no game meaning"),
    ("Named sites", "leisure=nature_reserve, boundary=protected_area", lambda t: t.get("leisure") == "nature_reserve" or t.get("boundary") == "protected_area",
     lambda d: sites(d, "reserve"), "sites t=reserve"),
    ("Landuse and leisure areas", "landuse=grass / meadow / recreation_ground", tag("landuse", {"grass", "meadow", "recreation_ground", "village_green"}),
     lambda d: sum(1 for a in d["areas"] if a["t"] == "grass"), "areas t=grass (includes natural=grassland and the golf course)"),
    ("Landuse and leisure areas", "leisure=park / garden", tag("leisure", {"park", "garden"}),
     lambda d: sum(1 for a in d["areas"] if a["t"] in ("park", "garden")), "areas"),
    ("Landuse and leisure areas", "leisure=pitch / stadium / track", tag("leisure", {"pitch", "stadium", "track"}),
     lambda d: sum(1 for a in d["areas"] if a["t"] in ("pitch", "track")), "areas t=pitch/track; sport=* is not kept (court markings: UBCS-124)"),
    ("Landuse and leisure areas", "leisure=swimming_pool", tag("leisure", "swimming_pool"),
     lambda d: sum(1 for a in d["areas"] if a["t"] == "pool"), "areas t=pool"),
    ("Landuse and leisure areas", "leisure=playground", tag("leisure", "playground"),
     lambda d: 0, "ground only (as plaza); equipment is a campus prop (UBCS-124)"),
    ("Landuse and leisure areas", "leisure=sports_centre / fitness_station / pitch_area", tag("leisure", {"sports_centre", "fitness_station", "pitch_area", "dog_park"}),
     lambda d: sites(d, "sports"), "named ones as sites t=sports"),
    ("Art and history", "tourism=artwork, historic=*", lambda t: t.get("tourism") == "artwork" or "historic" in t,
     lambda d: sum(1 for p in d["pois"] if p["t"] in ART | {"ruins", "cairn"}), "pois (artworks, named monuments and memorials, ruins, inscribed plaques; rendered by landmarks/)"),
    ("Art and history", "artist_name / inscription", lambda t: "artist_name" in t or "inscription" in t,
     lambda d: meta_all(d, "ar") + meta_all(d, "ins"), "ar / ins on pois"),
    ("Art and history", "tourism=information (boards, maps)", tag("tourism", "information"),
     lambda d: furn(d, "board") + pois(d, "board"), "furniture.board (outdoor boards and maps); named ones also pois t=board"),
    ("Art and history", "tourism=viewpoint / museum / attraction", tag("tourism", {"viewpoint", "museum", "attraction"}),
     lambda d: pois(d, "viewpoint", "museum", "attraction"), "pois"),
    ("Street furniture", "amenity=fountain", tag("amenity", "fountain"), lambda d: pois(d, "fountain"), "pois t=fountain"),
    ("Street furniture", "amenity=bench, leisure/amenity=picnic_table", lambda t: t.get("amenity") in ("bench", "picnic_table") or t.get("leisure") == "picnic_table",
     lambda d: furn(d, "bench", "seat", "picnic"), "furniture (indoor and upper-level ones skipped)"),
    ("Street furniture", "amenity=bicycle_parking", tag("amenity", "bicycle_parking"), lambda d: furn(d, "rack"), "furniture.rack (sheds, lockers and areas skipped)"),
    ("Street furniture", "amenity=waste_basket / recycling / waste_disposal", tag("amenity", {"waste_basket", "recycling", "waste_disposal"}),
     lambda d: furn(d, "bin", "recycle", "dumpster"), "furniture"),
    ("Street furniture", "emergency=phone", tag("emergency", "phone"), lambda d: furn(d, "sos"), "furniture.sos, blue light from landmarks/sites.js"),
    ("Street furniture", "amenity=drinking_water", tag("amenity", "drinking_water"), lambda d: furn(d, "water"), "furniture.water"),
    ("Street furniture", "amenity=post_box / vending_machine / telephone / bicycle_repair_station", tag("amenity", {"post_box", "vending_machine", "telephone", "bicycle_repair_station"}),
     lambda d: furn(d, "post", "vending", "phone", "fixit"), "furniture"),
    ("Street furniture", "amenity=toilets / bicycle_rental / car_sharing / parking_entrance", tag("amenity", {"toilets", "bicycle_rental", "car_sharing", "parking_entrance"}),
     lambda d: 0, "not kept (Mobi docks and toilets are campus props: UBCS-124)"),
    ("Street furniture", "emergency=fire_hydrant / defibrillator / fire_service_inlet", tag("emergency", {"fire_hydrant", "defibrillator", "fire_service_inlet"}),
     lambda d: 0, "not kept (campus props: UBCS-124)"),
    ("Street furniture", "highway=street_lamp", tag("highway", "street_lamp"), lambda d: 0, "not kept; lamps are generated along paths (world/lamps.js)"),
    ("man_made", "man_made=flagpole", tag("man_made", "flagpole"), lambda d: pois(d, "flagpole"), "pois"),
    ("man_made", "man_made=tower (observation, cooling, test)", lambda t: t.get("man_made") == "tower" and t.get("tower:type") not in ("communication", "lighting", "bell_tower"),
     lambda d: pois(d, "tower"), "pois t=tower (named nodes; the searchlight towers are modelled in landmarks/northshore.js)"),
    ("man_made", "man_made=mast / surveillance / street_cabinet / manhole", tag("man_made", {"mast", "surveillance", "street_cabinet", "manhole"}),
     lambda d: 0, "not kept (small props: UBCS-124)"),
    ("man_made", "man_made=monitoring_station / chimney / water_works / other", lambda t: "man_made" in t and t["man_made"] not in ("flagpole", "tower", "mast", "surveillance", "street_cabinet", "manhole"),
     lambda d: 0, "not kept; monitoring stations stop the generated Totem Field station"),
    ("Buildings", "building / building:part", building, lambda d: len(d["buildings"]), "buildings (parts split, underground skipped)"),
    ("Buildings", "named buildings", lambda t: building(t) and "name" in t, lambda d: count(d["buildings"], "n"), "buildings n"),
    ("Buildings", "building:levels", lambda t: building(t) and "building:levels" in t, lambda d: count(d["buildings"], "l"), "buildings l (and H)"),
    ("Buildings", "height", lambda t: building(t) and "height" in t, lambda d: len(d["buildings"]), "buildings H (from height, else levels, else size)"),
    ("Buildings", "roof:shape / colour / material", lambda t: building(t) and any(k in t for k in ("roof:shape", "roof:colour", "roof:material")),
     lambda d: sum(1 for b in d["buildings"] if any(k in b for k in ("rs", "rc", "rm"))), "buildings rs, rc, rm"),
    ("Buildings", "ubc:building_num", lambda t: building(t) and "ubc:building_num" in t, lambda d: count(d["buildings"], "no"), "buildings no"),
    ("Metadata", "addresses (addr:street)", tag("addr:street"), lambda d: meta_all(d, "ad"), "ad on buildings, pois, sites (shops keep none)"),
    ("Metadata", "operator", tag("operator"), lambda d: meta_all(d, "op"), "op (most operators sit on furniture, parking and transit, not kept)"),
    ("Metadata", "website", lambda t: "website" in t or "contact:website" in t, lambda d: meta_all(d, "w"), "w"),
    ("Metadata", "description", tag("description"), lambda d: meta_all(d, "d"), "d"),
    ("Metadata", "alt_name / short_name / loc_name / official_name", lambda t: any(k in t for k in ("alt_name", "short_name", "loc_name", "official_name")),
     lambda d: meta_all(d, "alt"), "alt"),
    ("Metadata", "start_date", tag("start_date"), lambda d: meta_all(d, "sd"), "sd"),
    ("Entrances", "entrance=*", tag("entrance"), lambda d: sum(len(v) // 2 for v in d.get("entrances", {}).values()), "entrances {kind: [x, z, ...]}"),
    ("Paths", "highway=footway / path / cycleway / pedestrian / steps / track", tag("highway", {"footway", "path", "cycleway", "pedestrian", "steps", "track", "bridleway"}),
     lambda d: sum(1 for r in d["roads"] if r["t"] != "road"), "roads t=path/steps (split at the coast, tunnels and indoor corridors skipped)"),
    ("Paths", "surface (non-plain)", lambda t: "highway" in t and t.get("surface", "").split(";")[0] not in SURFACE_PLAIN | {""},
     lambda d: count(d["roads"], "s"), "roads s (asphalt and concrete left implicit)"),
    ("Paths", "lit / tactile_paving / incline", lambda t: "lit" in t or "tactile_paving" in t or "incline" in t,
     lambda d: 0, "not kept"),
    ("Barriers", "barrier=bollard", tag("barrier", "bollard"), lambda d: furn(d, "bollard"), "furniture.bollard"),
    ("Barriers", "barrier=fence / wall / gate / retaining_wall / chain", tag("barrier", {"fence", "wall", "gate", "retaining_wall", "chain", "swing_gate", "lift_gate", "chain_link", "jersey_barrier", "cycle_barrier"}),
     lambda d: 0, "not kept (fences and gates: UBCS-122)"),
    ("Barriers", "barrier=hedge", tag("barrier", "hedge"), lambda d: 0, "not kept (vegetation: UBCS-121)"),
    ("Barriers", "barrier=kerb", tag("barrier", "kerb"), lambda d: 0, "not kept (kerb nodes on crossings)"),
    ("Vegetation", "natural=tree", tag("natural", "tree"), lambda d: sum(1 for t in d["trees"]), "trees (OSM trees plus scattered wood and park trees; species: UBCS-121)"),
    ("Vegetation", "natural=tree_row / shrubbery / scrub / wetland", tag("natural", {"tree_row", "shrubbery", "scrub", "wetland"}),
     lambda d: sum(1 for a in d["areas"] if a["t"] == "scrub"), "areas t=scrub; tree rows not kept (UBCS-121)"),
    ("Other", "power=*", tag("power"), lambda d: 0, "not kept"),
    ("Road control and road attributes", "highway=traffic_signals", tag("highway", "traffic_signals"),
     lambda d: len(ctl(d, "sig")), "ctl.sig: signal nodes grouped into junctions (kept counts junctions) with their legs; HAWK and mid-block signals go to ctl.ped"),
    ("Road control and road attributes", "crossing=traffic_signals / pedestrian_signals", tag("crossing", {"traffic_signals", "pedestrian_signals"}),
     lambda d: len(ctl(d, "ped")) // 5, "ctl.ped (pedestrian signal heads)"),
    ("Road control and road attributes", "highway=stop", tag("highway", "stop"),
     lambda d: len(ctl(d, "stop")) // 5, "ctl.stop, headed by direction (all-way flag from stop=all)"),
    ("Road control and road attributes", "highway=give_way", tag("highway", "give_way"),
     lambda d: len(ctl(d, "give")) // 4, "ctl.give, headed by direction"),
    ("Road control and road attributes", "highway=crossing, crossing=*, crossing:markings", lambda t: t.get("highway") == "crossing" or "crossing" in t,
     lambda d: len(ctl(d, "walk")) // 6, "ctl.walk with the marking style (crossings on footways only are not kept)"),
    ("Road control and road attributes", "oneway / junction=roundabout", lambda t: t.get("highway") in ROAD_CLASSES and ("oneway" in t or "junction" in t),
     lambda d: count(d["roads"], "o"), "roads o (1 along the line, -1 against)"),
    ("Road control and road attributes", "lanes", lambda t: t.get("highway") in ROAD_CLASSES and "lanes" in t, lambda d: count(d["roads"], "l"), "roads l"),
    ("Road control and road attributes", "maxspeed", lambda t: t.get("highway") in ROAD_CLASSES and "maxspeed" in t, lambda d: count(d["roads"], "v"), "roads v (km/h)"),
    ("Road control and road attributes", "turn:lanes / bus:lanes", lambda t: any(k.startswith(("turn:lanes", "bus:lanes")) for k in t), lambda d: sum(1 for r in d["roads"] if r.get("tf") or r.get("tb") or r.get("bl")), "roads tf/tb turn arrows per lane, bl bus lanes on one-ways"),
    ("Road control and road attributes", "parking:both / left / right", lambda t: any(k.startswith("parking:") for k in t) and "highway" in t,
     lambda d: 0, "not kept here (tagged parking lanes feed parked cars, --vehicles)"),
    ("Road control and road attributes", "cycleway / cycleway:left / right / both", lambda t: t.get("highway") in ROAD_CLASSES and any(k.startswith("cycleway") for k in t), lambda d: sum(1 for r in d["roads"] if r.get("c")), "roads c: painted and shared cycle lanes by side (separate tracks are their own paths)"),
    ("Road control and road attributes", "traffic_calming=*", tag("traffic_calming"), lambda d: len(ctl(d, "calm")) // 6, "ctl.calm: humps, bumps, cushions and tables on road nodes (ones tagged on footway ways are not kept)"),
    ("Road control and road attributes", "traffic_sign=maxspeed", tag("traffic_sign", "maxspeed"), lambda d: len(ctl(d, "speed")) // 5, "ctl.speed: speed limit signs on the nearest road, facing the traffic on their side"),
    ("Road control and road attributes", "highway=turning_circle / mini_roundabout", tag("highway", {"turning_circle", "turning_loop", "mini_roundabout"}), lambda d: 0, "not kept"),
    ("Road control and road attributes", "highway=speed_camera, railway=level_crossing / crossing", lambda t: t.get("highway") == "speed_camera" or t.get("railway") in ("level_crossing", "crossing"),
     lambda d: 0, "none in the bbox"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fetch", action="store_true")
    ap.add_argument("--data", default=str(ROOT / "data" / "campus.json"))
    ap.add_argument("--before")
    args = ap.parse_args()
    if args.fetch:
        q = f"[out:json][timeout:300];nwr({BBOX});out tags center qt;"
        req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "ubc-simulator-data-builder/1.0"})
        with urllib.request.urlopen(req, timeout=600) as resp:
            SRC.write_bytes(resp.read())
    tags = [e.get("tags", {}) for e in json.loads(SRC.read_text())["elements"] if e.get("tags")]
    now = json.loads(Path(args.data).read_text())
    before = json.loads(Path(args.before).read_text()) if args.before else None
    head = "| Family | OSM tags | In OSM |" + (" Kept before |" if before else "") + " Kept now | Where it lands, or who owns the gap |"
    print(head)
    print("|" + " --- |" * (head.count("|") - 1))
    for fam, label, pred, kept, where in FAMILIES:
        n = sum(1 for t in tags if pred(t))
        cols = [fam, label, str(n)] + ([str(kept(before))] if before else []) + [str(kept(now)), where]
        print("| " + " | ".join(cols) + " |")


if __name__ == "__main__":
    main()
