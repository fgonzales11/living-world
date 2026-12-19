# /// script
# requires-python = ">=3.11"
# dependencies = ["mcp==1.30.0"]
# ///
"""Local, read-only SI Boston tools. No checkout code is executed."""
import gzip
import json
import math
import os
from pathlib import Path
import re

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

ROOT = Path(os.getenv("SI_BOSTON_ROOT", Path.home() / "git/si-boston")).expanduser().resolve()
server = FastMCP("living-world")
READ = ToolAnnotations(readOnlyHint=True, openWorldHint=False)


def local(path):
    resolved = (ROOT / path).resolve()
    if not resolved.is_relative_to(ROOT):
        raise ValueError("Outside SI Boston checkout")
    return resolved


def read(path):
    return json.loads(local(path).read_text(encoding="utf8"))


def city(city_id):
    if not re.fullmatch("[a-z0-9][a-z0-9-]*", city_id):
        raise ValueError("Use an ID from list_cities")
    data = read(f"cities/{city_id}/city.json")
    if data["id"] != city_id:
        raise ValueError("City metadata does not match folder")
    return data


def atlas():
    for line in local("streaming/atlas-places.txt").read_text().splitlines():
        slug, name, lat, lon, half, label = line.split("|")
        yield dict(id=slug + "-streamed", name=name, lat=float(lat), lon=float(lon),
                   half_width_km=float(half), label=label)


@server.tool(annotations=READ)
def list_cities() -> dict:
    """List configured cities and ordered streamed atlas targets, including unbaked targets."""
    rows = []
    for folder in sorted(local("cities").iterdir()):
        if local(folder / "city.json").is_file():
            rows.append(dict(id=folder.name, name=city(folder.name)["name"]))
    return dict(configured=rows, atlas=list(atlas()))


@server.tool(annotations=READ)
def inspect_city(city_id: str) -> dict:
    """Return city geometry, camera presets and local data/<id>/city metadata identity."""
    c = city(city_id)
    tiles = Path("data") / city_id / "city"
    meta = None
    if local(tiles / "meta.json").is_file():
        meta = read(tiles / "meta.json").get("city", "boston")
    elif local(tiles / "meta.json.gz").is_file():
        with gzip.open(local(tiles / "meta.json.gz")) as f:
            meta = json.load(f).get("city")
    return dict(config={k: c.get(k) for k in ("id", "name", "region", "tz", "center", "bounds", "view", "places")},
                tile_city=meta, identity_matches=meta == city_id)


@server.tool(annotations=READ)
def search_sources(city_id: str, query: str = "", offset: int = 0) -> dict:
    """Search declared sources by text, 20 per page. Registry status is not live health."""
    city(city_id)
    if offset < 0:
        raise ValueError("Negative offset")
    seen, results = set(), []
    for directory in (f"cities/{city_id}/registry", "registry"):
        rows = []
        for path in sorted(local(directory).glob("*.json")):
            if not path.name.startswith("_"):
                rows.extend(read(path))
        for row in rows:
            if row["id"] in seen:
                continue
            item = {k: row.get(k) for k in ("id", "name", "provider", "category", "class",
                                           "status", "license", "limitations")}
            if query.casefold() in " ".join(map(str, item.values())).casefold():
                results.append(dict(item, registry=directory))
        seen.update(row["id"] for row in rows)
    return dict(total=len(results), sources=results[offset:offset+20])


@server.tool(annotations=READ)
def project_point(city_id: str, lat: float, lon: float) -> dict:
    """Convert WGS84 to shared/geo.ts local metres, x east and z south."""
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Invalid latitude or longitude")
    config = city(city_id)
    center, b = config["center"], config["bounds"]
    p = math.radians(center["lat"])
    dy = 111132.954 - 559.822 * math.cos(2*p) + 1.175 * math.cos(4*p)
    dx = 111412.84 * math.cos(p) - 93.5 * math.cos(3*p) + 0.118 * math.cos(5*p)
    return dict(x=(lon-center["lon"])*dx, z=(center["lat"]-lat)*dy,
                in_bounds=b["south"] <= lat <= b["north"] and b["west"] <= lon <= b["east"])


def cache_issues(target):
    # Match streaming/export-atlas.mjs cacheMatches, reporting individual failures.
    key = target["id"]
    base = Path("data") / key / "city"
    issues = []
    for filename in ("height.bin.gz", "shore.bin.gz"):
        if not local(base / filename).is_file():
            issues.append("missing " + filename)
    try:
        c = city(key)
        lat, lon, half = target["lat"], target["lon"], target["half_width_km"]
        if c["name"] != target["name"] or c["center"]["lat"] != lat or c["center"]["lon"] != lon:
            issues.append("name or center mismatch")
        x, y = half / (111.32 * math.cos(math.radians(lat))), half / 111
        expected = dict(south=lat-y, north=lat+y, west=lon-x, east=lon+x)
        if any(abs(c["bounds"][k]-v) > 0.0000051 for k, v in expected.items()):
            issues.append("bounds mismatch")
        total = read(base / "times.json")["total"]
        if type(total) not in (int, float) or not math.isfinite(total):
            issues.append("invalid bake time")
        with gzip.open(local(base / "meta.json.gz")) as f:
            if json.load(f)["city"] != key:
                issues.append("tile city mismatch")
    except (OSError, EOFError, ValueError, KeyError, TypeError) as exc:
        issues.append(str(exc))
    return issues


@server.tool(annotations=READ)
def audit_atlas() -> dict:
    """Check streamed cache inputs without baking. Does not verify rendered geometry or recipe freshness."""
    targets = list(atlas())
    failures = {t["id"]: problems for t in targets if (problems := cache_issues(t))}
    return dict(total=len(targets), matching=len(targets)-len(failures), failures=failures)


if __name__ == "__main__":
    server.run(transport="stdio")
