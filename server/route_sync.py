"""Automatic RailWorks route, station marker, milepost, and active-scenario stop resolver."""
from __future__ import annotations

import html
import json
import math
import os
import re
import subprocess
import tempfile
import threading
import time
import unicodedata
from pathlib import Path
from route_topology import parse_topology, RouteTopology

LAV_CORDOBA_MALAGA_ID = "53763e23-5e6c-4969-be2a-7b98bf06cbd6"
_CACHE_SCHEMA_VER = 5

_GENERIC_MARKER_RE = re.compile(
    r"^(?:\(s\)\s*)?(?:and[eé]n|plataforma|apartadero|v[ií]a(?:\s+de\s+servicio|\s+muerta)?|destino|portal|transferencia|siding|platform)\s*\d*$",
    re.I,
)
_IGNORED_MARKER_RE = re.compile(
    r"(?:^portal\b|v[ií]a\s+muerta|v[ií]a\s+de\b|apartadero|v[ií]a\s+de\s+servicio|almacen|topera|taller|ramal|transferencia|tope|\bmuelle\b|contenedores|\btcr\b|\blinea\s+c-?\d|entrada/salida|\(cerrada\)|cargadero|clasificaci[oó]n|cocheras|dep[oó]sito)",
    re.I,
)
_STATION_STRIP_RE = re.compile(
    r"(?:\s+(?:v[ií]a|via|and[eé]n|anden|sector)\s*[0-9A-Za-z]+.*$|\s+entrada/salida.*$|\s+\d{1,2}$)",
    re.I,
)
_PREFIX_LINE_RE = re.compile(r"^(?:C-?\d+\s+|\d{1,2}\.\s*)", re.I)
_GENERIC_LOCO_TOKENS = frozenset({"renfe", "spain", "es", "ave", "train", "railvehicles", "electric", "diesel", "engine", "motor", "coach", "wagon"})
_CONVENTIONAL_SERIES_RE = re.compile(
    r"(?:(?:^|[^0-9])(?:446|447|449|450|451|453|463|464|465|470|592|594|598|599)(?:[^0-9]|$)|(?:^|[^a-z0-9])(?:civia|traverso|flirt|cercanias)(?:[^a-z0-9]|$))",
    re.I,
)
_HS_PURE_SERIES_RE = re.compile(
    r"(?:(?:^|[^0-9])(?:100|102|103|104|112|114|407)(?:[^0-9]|$)|(?:^|[^a-z0-9])(?:velaro|avlo|ouigo|iryo|tgv)(?:[^a-z0-9]|$))",
    re.I,
)
_HS_SERIES_RE = re.compile(
    r"(?:(?:^|[^0-9])(?:100|102|103|104|112|114|120|121|130|407|730)(?:[^0-9]|$)|(?:^|[^a-z0-9])(?:velaro|avlo|ouigo|iryo|talgo|alvia|tgv)(?:[^a-z0-9]|$))",
    re.I,
)


def _clean_text(raw: str) -> str:
    txt = html.unescape(raw or "").strip()
    if "Ã" in txt or "Â" in txt:
        try:
            txt = txt.encode("latin-1").decode("utf-8")
        except Exception:
            pass
    return txt


def _norm_key(raw: str) -> str:
    txt = _clean_text(raw).lower().strip()
    return "".join(ch for ch in unicodedata.normalize("NFKD", txt) if not unicodedata.combining(ch))


def _root_station_key(raw: str) -> str:
    k = _norm_key(raw)
    k = re.sub(r"^(?:estacion\s+de\s+|estacion\s+|apeadero\s+de\s+|apeadero\s+)", "", k).strip()
    k = re.sub(r"(?:-renfe|\s+renfe|\s+adif|\s+\d{1,2})$", "", k).strip()
    return k


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    cos_lat = math.cos(math.radians((lat1 + lat2) * 0.5))
    dx = math.radians(lon2 - lon1) * 6371000.0 * cos_lat
    dy = math.radians(lat2 - lat1) * 6371000.0
    return math.hypot(dx, dy)


def _tile_to_latlon(origin_lat: float, origin_lon: float, tx: int, lx: float, tz: int, lz: float) -> tuple[float, float]:
    m_per_deg_lat = 110950.0
    m_per_deg_lon = max(1e-6, 111320.0 * math.cos(math.radians(origin_lat)))
    wx = tx * 1024.0 + lx
    wz = tz * 1024.0 + lz
    return (
        round(origin_lat + wz / m_per_deg_lat, 6),
        round(origin_lon + wx / m_per_deg_lon, 6),
    )


def normalize_station_name(raw_name: str) -> str:
    txt = _clean_text(raw_name)
    if not txt:
        return ""
    txt = txt.replace("_", " ").strip()
    txt = _PREFIX_LINE_RE.sub("", txt).strip()
    txt = _STATION_STRIP_RE.sub("", txt).strip()
    return txt or _clean_text(raw_name)


def _run_serz(serz_exe: Path, bin_path: Path, out_xml: Path) -> bool:
    try:
        proc = subprocess.run(
            [str(serz_exe), str(bin_path), f"/xml:{out_xml}"],
            capture_output=True,
            text=True,
            timeout=90,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return proc.returncode == 0 and out_xml.is_file()
    except Exception:
        return False


def _find_serz(rw_root: Path | None) -> Path | None:
    if not rw_root:
        return None
    for name in ("serz64.exe", "serz.exe"):
        cand = rw_root / name
        if cand.is_file():
            return cand
    return None


def _default_cache_dir() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA") or tempfile.gettempdir())
    cache = base / "ERTMS" / "route_cache_v2"
    cache.mkdir(parents=True, exist_ok=True)
    return cache


def _extract_dcsv_stations(product_dir: Path) -> list[dict]:
    """Read GPS route markers from Assets/.../<Provider>/<Product>/RouteMarkers/*.dcsv."""
    rm_dir = product_dir / "RouteMarkers"
    if not rm_dir.is_dir():
        return []
    stations: list[dict] = []
    seen = set()
    for dcsv in sorted(rm_dir.glob("*.dcsv")):
        try:
            txt = dcsv.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        for x_str, y_str, name_str in re.findall(
            r"<X[^>]*>([-\d.]+)</X>\s*<Y[^>]*>([-\d.]+)</Y>\s*<Name[^>]*>([^<]+)</Name>",
            txt,
            re.S,
        ):
            try:
                lon = float(x_str)
                lat = float(y_str)
            except ValueError:
                continue
            if not (-85.0 <= lat <= 85.0 and -180.0 <= lon <= 180.0):
                continue
            name = normalize_station_name(name_str)
            if not name or _IGNORED_MARKER_RE.search(name):
                continue
            key = (name.lower(), round(lat, 3), round(lon, 3))
            if key not in seen:
                seen.add(key)
                stations.append({"name": name, "rawName": _clean_text(name_str), "lat": lat, "lon": lon})
    return stations


def _parse_tracks_xml_stream(xml_path: Path, origin_lat: float, origin_lon: float) -> dict:
    """Stream-parse decompiled Tracks.xml into track samples (split by 1435mm vs all), markers, and mileposts."""
    track_cells: dict[tuple[int, int], tuple[float, float]] = {}
    ave_cells: dict[tuple[int, int], tuple[float, float]] = {}
    markers: list[dict] = []
    mileposts: list[dict] = []

    m_per_deg_lat = 110950.0
    m_per_deg_lon = max(1e-6, 111320.0 * math.cos(math.radians(origin_lat)))

    def add_track_pt(wx: float, wz: float, is_1435: bool) -> None:
        if abs(wx) > 500000.0 or abs(wz) > 500000.0:
            return
        lat = round(origin_lat + wz / m_per_deg_lat, 5)
        lon = round(origin_lon + wx / m_per_deg_lon, 5)
        cell = (int(round(wx / 20.0)), int(round(wz / 20.0)))
        if cell not in track_cells:
            track_cells[cell] = (lat, lon)
        if is_1435 and cell not in ave_cells:
            ave_cells[cell] = (lat, lon)

    re_dist = re.compile(r"<Distance[^>]*>([-+\deE.]+)</Distance>")
    re_rbl = re.compile(r"<RBottomLeft[^>]*>([-+\deE.]+)\s+([-+\deE.]+)</RBottomLeft>")
    re_ext = re.compile(r"<RExtents[^>]*>([-+\deE.]+)\s+([-+\deE.]+)</RExtents>")
    re_str_tag = re.compile(r"<(Spanish|English|DisplayName)[^>]*>([^<]*)</\1>")
    re_bp = re.compile(r"<BlueprintID[^>]*>([^<]+)</BlueprintID>")

    mode = None  # None | 'ribbon' | 'marker' | 'milepost'
    ribbon_tx = ribbon_tz = None
    ribbon_bl = ribbon_ext = None
    ribbon_1435 = False
    in_r_x = in_r_z = False

    mk_es = mk_en = mk_dn = mk_bp = ""
    mk_tx = mk_tz = None
    mk_lx = mk_lz = None
    in_pos = False
    axis = None
    coord_kind = None
    mp_dist = None

    def flush_ribbon() -> None:
        if ribbon_tx is None or ribbon_tz is None:
            return
        if abs(ribbon_tx) > 500 or abs(ribbon_tz) > 500:
            return
        if ribbon_bl is not None and ribbon_ext is not None:
            bx, bz = ribbon_bl
            ex, ez = ribbon_ext
            if abs(bx) <= 4096.0 and abs(bz) <= 4096.0 and abs(ex) <= 4096.0 and abs(ez) <= 4096.0:
                add_track_pt(ribbon_tx * 1024.0 + bx + ex * 0.5, ribbon_tz * 1024.0 + bz + ez * 0.5, ribbon_1435)
                add_track_pt(ribbon_tx * 1024.0 + bx, ribbon_tz * 1024.0 + bz, ribbon_1435)
                add_track_pt(ribbon_tx * 1024.0 + bx + ex, ribbon_tz * 1024.0 + bz + ez, ribbon_1435)
                return
        add_track_pt(ribbon_tx * 1024.0 + 512.0, ribbon_tz * 1024.0 + 512.0, ribbon_1435)

    def flush_marker() -> None:
        if mk_tx is None or mk_tz is None or mk_lx is None or mk_lz is None:
            return
        if abs(mk_tx) > 500 or abs(mk_tz) > 500 or abs(mk_lx) > 4096.0 or abs(mk_lz) > 4096.0:
            return
        raw_name = _clean_text(mk_es or mk_en or mk_dn)
        if not raw_name:
            return
        lat, lon = _tile_to_latlon(origin_lat, origin_lon, mk_tx, mk_lx, mk_tz, mk_lz)
        bp_low = mk_bp.lower()
        kind = "platform" if "platform" in bp_low else "destination" if "destination" in bp_low else "siding" if "siding" in bp_low else "marker"
        markers.append({"rawName": raw_name, "name": normalize_station_name(raw_name), "kind": kind, "lat": lat, "lon": lon})

    def flush_milepost() -> None:
        if mp_dist is None or mk_tx is None or mk_tz is None or mk_lx is None or mk_lz is None:
            return
        if abs(mk_tx) > 500 or abs(mk_tz) > 500 or abs(mk_lx) > 4096.0 or abs(mk_lz) > 4096.0:
            return
        lat, lon = _tile_to_latlon(origin_lat, origin_lon, mk_tx, mk_lx, mk_tz, mk_lz)
        mileposts.append({"km": round(mp_dist, 3), "lat": lat, "lon": lon})

    with open(xml_path, "r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            s = line.strip()
            if not s:
                continue

            if mode == "ribbon":
                if "<Network-cTrackMarkerProperty " in s or "<Network-cMilepostProperty " in s:
                    flush_ribbon()
                    mode = None
                else:
                    if "1435mm" in s:
                        ribbon_1435 = True
                    if s == "<X>":
                        in_r_x = True
                    elif s == "</X>":
                        in_r_x = False
                    elif s == "<Z>":
                        in_r_z = True
                    elif s == "</Z>":
                        in_r_z = False
                    elif in_r_x and ribbon_tx is None:
                        m = re_dist.search(s)
                        if m:
                            try:
                                ribbon_tx = int(round(float(m.group(1))))
                            except ValueError:
                                pass
                    elif in_r_z and ribbon_tz is None:
                        m = re_dist.search(s)
                        if m:
                            try:
                                ribbon_tz = int(round(float(m.group(1))))
                            except ValueError:
                                pass
                    elif ribbon_bl is None and "<RBottomLeft" in s:
                        m = re_rbl.search(s)
                        if m:
                            try:
                                ribbon_bl = (float(m.group(1)), float(m.group(2)))
                            except ValueError:
                                pass
                    elif ribbon_ext is None and "<RExtents" in s:
                        m = re_ext.search(s)
                        if m:
                            try:
                                ribbon_ext = (float(m.group(1)), float(m.group(2)))
                            except ValueError:
                                pass
                    if "</Network-cTrackRibbon>" in s:
                        flush_ribbon()
                        mode = None
                    continue

            if mode is None:
                if "<Network-cTrackRibbon " in s or s.startswith("<Network-cTrackRibbon>"):
                    mode = "ribbon"
                    ribbon_tx = ribbon_tz = None
                    ribbon_bl = ribbon_ext = None
                    ribbon_1435 = False
                    in_r_x = in_r_z = False
                elif "<Network-cTrackMarkerProperty " in s:
                    mode = "marker"
                    mk_es = mk_en = mk_dn = mk_bp = ""
                    mk_tx = mk_tz = None
                    mk_lx = mk_lz = None
                    in_pos = False
                    axis = coord_kind = None
                elif "<Network-cMilepostProperty " in s:
                    mode = "milepost"
                    mp_dist = None
                    mk_tx = mk_tz = None
                    mk_lx = mk_lz = None
                    in_pos = False
                    axis = coord_kind = None
                continue

            if mode == "marker":
                if not in_pos:
                    m = re_str_tag.search(s)
                    if m:
                        tname, tval = m.group(1), m.group(2).strip()
                        if tname == "Spanish" and tval and not mk_es:
                            mk_es = tval
                        elif tname == "English" and tval and not mk_en:
                            mk_en = tval
                        elif tname == "DisplayName" and tval and not mk_dn:
                            mk_dn = tval
                    mbp = re_bp.search(s)
                    if mbp and not mk_bp:
                        mk_bp = mbp.group(1)
                    if "<RFarPosition>" in s:
                        in_pos = True
                else:
                    if s == "<X>":
                        axis = "X"
                    elif s == "<Z>":
                        axis = "Z"
                    elif s == "<RouteCoordinate>":
                        coord_kind = "route"
                    elif s == "<TileCoordinate>":
                        coord_kind = "tile"
                    elif axis and coord_kind:
                        md = re_dist.search(s)
                        if md:
                            try:
                                v = float(md.group(1))
                            except ValueError:
                                v = 0.0
                            if axis == "X" and coord_kind == "route":
                                mk_tx = int(round(v))
                            elif axis == "X" and coord_kind == "tile":
                                mk_lx = v
                            elif axis == "Z" and coord_kind == "route":
                                mk_tz = int(round(v))
                            elif axis == "Z" and coord_kind == "tile":
                                mk_lz = v
                    if "</RFarPosition>" in s:
                        flush_marker()
                        mode = None
                if "</Network-cTrackMarkerProperty>" in s:
                    if in_pos:
                        flush_marker()
                    mode = None
                continue

            if mode == "milepost":
                if mp_dist is None and not in_pos:
                    md = re_dist.search(s)
                    if md:
                        try:
                            mp_dist = float(md.group(1))
                        except ValueError:
                            pass
                if "<RFarPosition>" in s:
                    in_pos = True
                elif in_pos:
                    if s == "<X>":
                        axis = "X"
                    elif s == "<Z>":
                        axis = "Z"
                    elif s == "<RouteCoordinate>":
                        coord_kind = "route"
                    elif s == "<TileCoordinate>":
                        coord_kind = "tile"
                    elif axis and coord_kind:
                        md = re_dist.search(s)
                        if md:
                            try:
                                v = float(md.group(1))
                            except ValueError:
                                v = 0.0
                            if axis == "X" and coord_kind == "route":
                                mk_tx = int(round(v))
                            elif axis == "X" and coord_kind == "tile":
                                mk_lx = v
                            elif axis == "Z" and coord_kind == "route":
                                mk_tz = int(round(v))
                            elif axis == "Z" and coord_kind == "tile":
                                mk_lz = v
                    if "</RFarPosition>" in s:
                        flush_milepost()
                        mode = None
                if "</Network-cMilepostProperty>" in s:
                    if in_pos:
                        flush_milepost()
                    mode = None

    return {
        "trackPoints": [[lat, lon] for lat, lon in track_cells.values()],
        "aveTrackPoints": [[lat, lon] for lat, lon in ave_cells.values()],
        "markers": markers,
        "mileposts": mileposts,
    }


def _enrich_and_merge_stations(markers: list[dict], dcsv_stations: list[dict]) -> list[dict]:
    """Attach clean station/.dcsv names to generic markers and return unique station entries."""
    station_buckets: list[dict] = []

    # 1. Collect all explicit non-generic passenger/route stations from Tracks.bin and .dcsv
    for mk in markers:
        raw = mk["rawName"]
        name = mk["name"]
        if _GENERIC_MARKER_RE.match(raw):
            continue
        if mk["kind"] == "siding" or _IGNORED_MARKER_RE.search(raw) or _IGNORED_MARKER_RE.search(name):
            continue
        mk["resolvedStation"] = name
        merged = False
        rkey = _root_station_key(name)
        for sb in station_buckets:
            if _root_station_key(sb["name"]) == rkey and _haversine_m(sb["lat"], sb["lon"], mk["lat"], mk["lon"]) <= 950.0:
                merged = True
                break
        if not merged and name:
            station_buckets.append({
                "name": name,
                "lat": mk["lat"],
                "lon": mk["lon"],
                "kind": mk["kind"],
            })

    for st in dcsv_stations:
        if _IGNORED_MARKER_RE.search(st["name"]):
            continue
        rkey = _root_station_key(st["name"])
        if any(
            (_haversine_m(st["lat"], st["lon"], b["lat"], b["lon"]) <= 350.0)
            or (_root_station_key(b["name"]) == rkey and _haversine_m(st["lat"], st["lon"], b["lat"], b["lon"]) <= 950.0)
            for b in station_buckets
        ):
            continue
        station_buckets.append({
            "name": st["name"],
            "lat": st["lat"],
            "lon": st["lon"],
            "kind": "dcsv",
        })

    # 2. Enrich generic markers (e.g. Anden116, Via 2, Apartadero) with nearest real station name
    ref_stations = station_buckets + dcsv_stations
    for mk in markers:
        if "resolvedStation" in mk:
            continue
        raw = mk["rawName"]
        best_name = mk["name"]
        if ref_stations:
            nearest = min(ref_stations, key=lambda st: _haversine_m(mk["lat"], mk["lon"], st["lat"], st["lon"]))
            if _haversine_m(mk["lat"], mk["lon"], nearest["lat"], nearest["lon"]) <= 2500.0:
                best_name = nearest["name"]
        mk["resolvedStation"] = best_name

    return station_buckets


def _parse_scenario_stops(
    serz_exe: Path,
    scen_dir: Path,
    origin_lat: float,
    origin_lon: float,
    marker_lookup: dict[str, dict],
    stations: list[dict] | None = None,
) -> dict | None:
    sbin = scen_dir / "Scenario.bin"
    if not sbin.is_file():
        return None
    with tempfile.TemporaryDirectory(prefix="ertms_sc_", ignore_cleanup_errors=True) as td:
        out_xml = Path(td) / "scen.xml"
        if not _run_serz(serz_exe, sbin, out_xml):
            return None
        sxml = out_xml.read_text(encoding="utf-8", errors="ignore")

    drv_match = re.search(r"<PlayerDriver d:type=\"bool\">1</PlayerDriver>.*?</cDriver>", sxml, re.S)
    start_lat = start_lon = None
    for pos_m in re.finditer(r"<cOwnedEntity.*?<PlayerDriver d:type=\"bool\">1</PlayerDriver>.*?</cOwnedEntity>", sxml, re.S):
        p = pos_m.group(0)
        rx = re.search(r"<X>.*?<RouteCoordinate>.*?<Distance[^>]*>([-\d]+)</Distance>.*?<TileCoordinate>.*?<Distance[^>]*>([-\d.]+)</Distance>", p, re.S)
        rz = re.search(r"<Z>.*?<RouteCoordinate>.*?<Distance[^>]*>([-\d]+)</Distance>.*?<TileCoordinate>.*?<Distance[^>]*>([-\d.]+)</Distance>", p, re.S)
        if rx and rz:
            start_lat, start_lon = _tile_to_latlon(origin_lat, origin_lon, int(rx.group(1)), float(rx.group(2)), int(rz.group(1)), float(rz.group(2)))
            break

    stops: list[dict] = []
    if drv_match:
        blk = drv_match.group(0)
        for tag_m in re.finditer(r"<cDriverInstructionTarget[^>]*>(.*?)</cDriverInstructionTarget>", blk, re.S):
            t = tag_m.group(1)
            dn_m = re.search(r"<DisplayName[^>]*>([^<]+)</DisplayName>", t)
            en_m = re.search(r"<EntityName[^>]*>([^<]*)</EntityName>", t)
            dur_m = re.search(r"<DurationSecs[^>]*>([-\d.]+)</DurationSecs>", t)
            tm_m = re.search(r"<Timetabled[^>]*>(\d)</Timetabled>", t)
            if not dn_m:
                continue
            raw_stop = _clean_text(dn_m.group(1))
            entity_key = _clean_text(en_m.group(1) if en_m else raw_stop).lower()
            mk_info = marker_lookup.get(entity_key) or marker_lookup.get(raw_stop.lower())
            after = blk[tag_m.end():tag_m.end() + 700]
            due_m = re.search(r"<(?:DueTime|ArrivalTime|Deadline)>.*?<_iHour[^>]*>(\d+).*?<_iMinute[^>]*>(\d+).*?<_iSeconds[^>]*>(\d+)", after, re.S)
            due_str = None
            if due_m:
                hh, mm, _ss = int(due_m.group(1)), int(due_m.group(2)), int(due_m.group(3))
                if hh > 0 or mm > 0:
                    due_str = f"{hh:02d}:{mm:02d}"
            st_label = mk_info["station"] if mk_info else normalize_station_name(raw_stop)
            if _GENERIC_MARKER_RE.match(st_label) and mk_info and stations:
                nearest_st = min(stations, key=lambda s: _haversine_m(mk_info["lat"], mk_info["lon"], s["lat"], s["lon"]))
                if _haversine_m(mk_info["lat"], mk_info["lon"], nearest_st["lat"], nearest_st["lon"]) <= 2500.0:
                    st_label = nearest_st["name"]
            if _GENERIC_MARKER_RE.match(st_label) or _IGNORED_MARKER_RE.search(st_label):
                # Keep timetabled/long stops, skip anonymous passing waypoints
                dur_v = int(round(float(dur_m.group(1)))) if dur_m else 0
                if not (tm_m and tm_m.group(1) == "1") and dur_v <= 0:
                    continue
            stops.append({
                "name": raw_stop,
                "station": st_label,
                "timetabled": bool(tm_m and tm_m.group(1) == "1"),
                "durationSec": int(round(float(dur_m.group(1)))) if dur_m else 0,
                "dueTime": due_str,
                "lat": mk_info["lat"] if mk_info else None,
                "lon": mk_info["lon"] if mk_info else None,
            })

    return {"startLat": start_lat, "startLon": start_lon, "stops": stops}


class RouteSyncManager:
    """Discovers installed routes, caches Tracks.bin/Scenario.bin data, and resolves live position."""

    def __init__(self, rw_root: str | Path | None = None, cache_dir: Path | None = None):
        self.rw_root = Path(rw_root) if rw_root else None
        self.serz_exe = _find_serz(self.rw_root)
        self.cache_dir = cache_dir or _default_cache_dir()
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._routes: dict[str, dict] = {}
        self._indexed: dict[str, dict] = {}
        self._topology_graphs: dict[str, tuple[dict, RouteTopology]] = {}
        self._indexing: set[str] = set()
        self._failed: set[str] = set()
        self._scenarios_cache: dict[str, dict] = {}
        self._ready = False
        self._last_eval_ts = 0.0
        self._last_ctx: dict | None = None
        self._locked_route_id: str | None = None
        self.preferred_route_id: str | None = None
        self._locked_pos: tuple[float, float] | None = None
        self._pos_lock = threading.Lock()
        self._pos_event = threading.Event()
        self._latest_inputs: tuple | None = None
        if self.rw_root and (self.rw_root / "Content" / "Routes").is_dir():
            threading.Thread(target=self._scan_route_headers, daemon=True).start()
            threading.Thread(target=self._resolver_worker, daemon=True).start()

    def _resolver_worker(self) -> None:
        while True:
            self._pos_event.wait(timeout=0.5)
            self._pos_event.clear()
            with self._pos_lock:
                inp = self._latest_inputs
            if not inp or not self._ready:
                continue
            lat, lon, loco, sim_seconds, hx, hy, spd = inp
            try:
                self._last_ctx = self.resolve(lat, lon, loco=loco, sim_seconds=sim_seconds, heading_x=hx, heading_y=hy, speed_kmh=spd)
            except Exception:
                pass

    def update_and_get(
        self,
        lat: float,
        lon: float,
        loco: str = "",
        sim_seconds: float = 0.0,
        heading_x: float = 0.0,
        heading_y: float = 0.0,
        speed_kmh: float = 0.0,
    ) -> dict | None:
        """Non-blocking entry point for the 60 Hz bridge loop; resolves in background thread."""
        if abs(lat) >= 10.0 and abs(lon) >= 0.05:
            with self._pos_lock:
                self._latest_inputs = (lat, lon, loco, sim_seconds, heading_x, heading_y, speed_kmh)
            now = time.monotonic()
            if (now - self._last_eval_ts) >= 0.45 or self._last_ctx is None:
                self._pos_event.set()
        return self._last_ctx

    def _load_template_origins(self) -> dict[str, list[float]]:
        tpl_cache_path = self.cache_dir / "templates.json"
        if tpl_cache_path.is_file():
            try:
                return json.loads(tpl_cache_path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return {}

    def _save_template_origins(self, tpl_map: dict[str, list[float]]) -> None:
        try:
            (self.cache_dir / "templates.json").write_text(json.dumps(tpl_map), encoding="utf-8")
        except Exception:
            pass

    def _find_product_dir(self, prov: str, prod: str) -> Path | None:
        if not self.rw_root:
            return None
        assets = self.rw_root / "Assets"
        direct = assets / prov / prod
        if direct.is_dir():
            return direct
        try:
            for sub in assets.iterdir():
                if sub.is_dir():
                    cand = sub / prov / prod
                    if cand.is_dir():
                        return cand
        except Exception:
            pass
        return None

    def _resolve_template_origin(self, tpl_map: dict[str, list[float]], prov: str, prod: str, bp_rel: str) -> tuple[float | None, float | None]:
        key = f"{prov}|{prod}|{bp_rel}".lower()
        if key in tpl_map:
            return tpl_map[key][0], tpl_map[key][1]
        base = self._find_product_dir(prov, prod)
        if not base:
            return None, None
        cand_xml = base / bp_rel
        cand_bin = base / bp_rel.replace(".xml", ".bin")
        txt = ""
        if cand_xml.is_file():
            txt = cand_xml.read_text(encoding="utf-8", errors="ignore")
        elif cand_bin.is_file() and self.serz_exe:
            with tempfile.TemporaryDirectory(prefix="ertms_tpl_", ignore_cleanup_errors=True) as td:
                out_xml = Path(td) / "tpl.xml"
                if _run_serz(self.serz_exe, cand_bin, out_xml):
                    txt = out_xml.read_text(encoding="utf-8", errors="ignore")
        la = re.search(r"<OriginLatitude[^>]*>([-\d.]+)</OriginLatitude>", txt)
        lo = re.search(r"<OriginLongitude[^>]*>([-\d.]+)</OriginLongitude>", txt)
        if la and lo:
            lat, lon = float(la.group(1)), float(lo.group(1))
            tpl_map[key] = [lat, lon]
            self._save_template_origins(tpl_map)
            return lat, lon
        return None, None

    def _scan_route_headers(self) -> None:
        routes_dir = self.rw_root / "Content" / "Routes"
        tpl_map = self._load_template_origins()
        dcsv_by_prod: dict[str, list[dict]] = {}
        found_routes: dict[str, dict] = {}

        for entry in routes_dir.iterdir():
            if not entry.is_dir():
                continue
            rp = entry / "RouteProperties.xml"
            tracks_bin = entry / "Networks" / "Tracks.bin"
            if not rp.is_file() or not tracks_bin.is_file():
                continue
            try:
                txt = rp.read_text(encoding="utf-8", errors="ignore")
            except Exception:
                continue
            sp = re.findall(r"<Spanish[^>]*>([^<]+)</Spanish>", txt)
            en = re.findall(r"<English[^>]*>([^<]+)</English>", txt)
            name = _clean_text(next((x for x in sp if x.strip()), "") or next((x for x in en if x.strip()), "") or entry.name)
            bp = re.search(
                r"<BlueprintID>\s*<iBlueprintLibrary-cAbsoluteBlueprintID>.*?<Provider[^>]*>([^<]+)</Provider>.*?<Product[^>]*>([^<]+)</Product>.*?<BlueprintID[^>]*>([^<]+)</BlueprintID>",
                txt,
                re.S,
            )
            olat = olon = None
            dcsv_stations: list[dict] = []
            if bp:
                prov, prod, bp_rel = bp.group(1).strip(), bp.group(2).strip(), bp.group(3).strip()
                olat, olon = self._resolve_template_origin(tpl_map, prov, prod, bp_rel)
                p_key = f"{prov}|{prod}".lower()
                if p_key not in dcsv_by_prod:
                    p_dir = self._find_product_dir(prov, prod)
                    dcsv_by_prod[p_key] = _extract_dcsv_stations(p_dir) if p_dir else []
                dcsv_stations = dcsv_by_prod.get(p_key, [])
            if olat is None or olon is None:
                continue

            scenarios: list[dict] = []
            sc_dir = entry / "Scenarios"
            if sc_dir.is_dir():
                for sc in sc_dir.iterdir():
                    sp_xml = sc / "ScenarioProperties.xml"
                    if not sp_xml.is_file():
                        continue
                    try:
                        stxt = sp_xml.read_text(encoding="utf-8", errors="ignore")
                    except Exception:
                        continue
                    s_es = re.findall(r"<Spanish[^>]*>([^<]+)</Spanish>", stxt)
                    s_en = re.findall(r"<English[^>]*>([^<]+)</English>", stxt)
                    sname = _clean_text(next((x for x in s_es if x.strip()), "") or next((x for x in s_en if x.strip()), "") or sc.name)
                    st_m = re.search(r"<StartTime[^>]*>([-\d.]+)</StartTime>", stxt)
                    start_sec = float(st_m.group(1)) if st_m else 0.0
                    preload = " ".join(re.findall(r"<(?:Product|English|Spanish|BlueprintID)[^>]*>([^<]+)</", stxt))
                    save_bin = sc / "CurrentSave.bin"
                    save_mtime = save_bin.stat().st_mtime if save_bin.is_file() else 0.0
                    scenarios.append({
                        "scenarioId": sc.name,
                        "name": sname,
                        "dir": sc,
                        "startTimeSec": start_sec,
                        "hints": preload.lower(),
                        "saveMtime": save_mtime,
                    })

            rid = entry.name.lower()
            found_routes[rid] = {
                "routeId": rid,
                "name": name,
                "dir": entry,
                "tracksBin": tracks_bin,
                "originLat": olat,
                "originLon": olon,
                "dcsvStations": dcsv_stations,
                "scenarios": scenarios,
            }

        with self._lock:
            self._routes = found_routes
            self._ready = True
        for rid in found_routes:
            self._try_load_cached_route(rid)

    def _cache_path(self, route_id: str) -> Path:
        return self.cache_dir / f"{route_id}.json"

    def _try_load_cached_route(self, route_id: str) -> bool:
        rinfo = self._routes.get(route_id)
        cp = self._cache_path(route_id)
        if not rinfo or not cp.is_file():
            return False
        try:
            st = rinfo["tracksBin"].stat()
            sig = f"{st.st_size}:{int(st.st_mtime)}"
            data = json.loads(cp.read_text(encoding="utf-8"))
            if data.get("tracksSig") == sig and data.get("schemaVer") == _CACHE_SCHEMA_VER and "aveTrackPoints" in data:
                with self._lock:
                    self._indexed[route_id] = data
                return True
        except Exception:
            pass
        return False

    def _index_route_worker(self, route_id: str) -> None:
        try:
            rinfo = self._routes.get(route_id)
            if not rinfo or not self.serz_exe:
                return
            st = rinfo["tracksBin"].stat()
            sig = f"{st.st_size}:{int(st.st_mtime)}"
            with tempfile.TemporaryDirectory(prefix="ertms_tr_", ignore_cleanup_errors=True) as td:
                xml_p = Path(td) / "tracks.xml"
                if not _run_serz(self.serz_exe, rinfo["tracksBin"], xml_p):
                    return
                parsed = _parse_tracks_xml_stream(xml_p, rinfo["originLat"], rinfo["originLon"])
                topology = parse_topology(xml_p)
            stations = _enrich_and_merge_stations(parsed["markers"], rinfo["dcsvStations"])
            marker_lookup = {
                mk["rawName"].lower(): {
                    "lat": mk["lat"],
                    "lon": mk["lon"],
                    "station": mk.get("resolvedStation") or mk["name"],
                }
                for mk in parsed["markers"]
            }
            payload = {
                "routeId": route_id,
                "schemaVer": _CACHE_SCHEMA_VER,
                "tracksSig": sig,
                "trackPoints": parsed["trackPoints"],
                "aveTrackPoints": parsed["aveTrackPoints"],
                "stations": stations,
                "mileposts": parsed["mileposts"],
                "markerLookup": marker_lookup,
                "topology": topology,
            }
            try:
                self._cache_path(route_id).write_text(json.dumps(payload), encoding="utf-8")
            except Exception:
                pass
            with self._lock:
                self._indexed[route_id] = payload
        finally:
            with self._lock:
                self._indexing.discard(route_id)
                if route_id not in self._indexed:
                    self._failed.add(route_id)

    def _schedule_index(self, route_id: str) -> None:
        with self._lock:
            if route_id in self._indexed or route_id in self._indexing or route_id in self._failed:
                return
            self._indexing.add(route_id)
        threading.Thread(target=self._index_route_worker, args=(route_id,), daemon=True).start()

    def _get_scenario_detail(self, rinfo: dict, sc: dict, indexed: dict | None) -> dict | None:
        sc_id = sc["scenarioId"].lower()
        with self._lock:
            cached = self._scenarios_cache.get(sc_id)
        if cached is not None:
            return cached
        if not self.serz_exe or not indexed:
            return None
        sc_cache_file = self.cache_dir / f"sc_v{_CACHE_SCHEMA_VER}_{sc_id}.json"
        if sc_cache_file.is_file():
            try:
                data = json.loads(sc_cache_file.read_text(encoding="utf-8"))
                with self._lock:
                    self._scenarios_cache[sc_id] = data
                return data
            except Exception:
                pass
        detail = _parse_scenario_stops(
            self.serz_exe,
            sc["dir"],
            rinfo["originLat"],
            rinfo["originLon"],
            indexed.get("markerLookup", {}),
            indexed.get("stations", []),
        )
        if detail:
            try:
                sc_cache_file.write_text(json.dumps(detail), encoding="utf-8")
            except Exception:
                pass
            with self._lock:
                self._scenarios_cache[sc_id] = detail
        return detail

    def resolve(
        self,
        lat: float,
        lon: float,
        loco: str = "",
        sim_seconds: float = 0.0,
        heading_x: float = 0.0,
        heading_y: float = 0.0,
        speed_kmh: float = 0.0,
    ) -> dict | None:
        with self._lock:
            routes_snap = dict(self._routes)
        if not routes_snap or abs(lat) < 10.0 or abs(lon) < 0.05:
            return None

        now = time.monotonic()
        if self._last_ctx and (now - self._last_eval_ts) < 0.45:
            return self._last_ctx
        self._last_eval_ts = now

        if self._locked_pos and _haversine_m(lat, lon, self._locked_pos[0], self._locked_pos[1]) > 4000.0:
            self._locked_route_id = None
            self.preferred_route_id = None
        self._locked_pos = (lat, lon)

        # Check all routes whose template origin lies within 600 km (routes like Catalunya Express span 300+ km)
        candidates = []
        for rid, rinfo in routes_snap.items():
            d_org = _haversine_m(lat, lon, rinfo["originLat"], rinfo["originLon"])
            if d_org <= 600000.0:
                candidates.append((d_org, rid, rinfo))
        if not candidates:
            return None
        candidates.sort(key=lambda item: item[0])

        any_indexing = False
        unindexed_candidates: list[dict] = []
        scored: list[tuple[float, float, str, dict, dict | None]] = []
        loco_low = (loco or "").lower()
        loco_tokens = [
            tok for tok in re.split(r"[^a-z0-9]+", loco_low)
            if len(tok) >= 3 and tok not in _GENERIC_LOCO_TOKENS
        ]
        for d_org, rid, rinfo in candidates:
            with self._lock:
                idx = self._indexed.get(rid)
                failed = rid in self._failed
            if idx is None:
                if not failed:
                    dcsv = rinfo.get("dcsvStations") or []
                    dcsv_near = any(_haversine_m(lat, lon, s["lat"], s["lon"]) <= 50000.0 for s in dcsv)
                    has_close_match = any(s[1] <= 5000.0 for s in scored)
                    if d_org <= 120000.0 or dcsv_near or (not has_close_match and not any_indexing):
                        self._schedule_index(rid)
                        any_indexing = True
                        unindexed_candidates.append(rinfo)
                continue

            pts = idx.get("trackPoints") or []
            if not pts:
                continue
            distance = min(_haversine_m(lat, lon, pt[0], pt[1]) for pt in pts)
            scored.append((distance, distance, rid, rinfo, idx))

        if any_indexing and not scored:
            return {"status": "indexing", "routeId": None, "routeName": None, "isLavCordobaMalaga": False}
        if not scored:
            return None

        scored.sort(key=lambda x: x[0])
        _score, raw_dist_m, best_rid, best_rinfo, best_idx = scored[0]
        if any_indexing:
            same_origin_unindexed = any(
                _haversine_m(u_r["originLat"], u_r["originLon"], best_rinfo["originLat"], best_rinfo["originLon"]) < 5000.0
                for u_r in unindexed_candidates
            )
            if raw_dist_m > 500.0 or (self._locked_route_id is None and same_origin_unindexed):
                return {"status": "indexing", "routeId": None, "routeName": None, "isLavCordobaMalaga": False}
        if raw_dist_m > 8000.0:
            self._locked_route_id = None
            return None
        # Overlapping routes can contain identical track geometry. A train
        # model alone cannot identify which copy of the track the player loaded.
        nearby = [item for item in scored if item[1] <= raw_dist_m + 50.0]
        choices = [{"id": item[2], "name": item[3]["name"]} for item in nearby]
        if len(nearby) > 1:
            preferred = self.preferred_route_id or self._locked_route_id
            previous = next((item for item in nearby if item[2] == preferred), None)
            if previous is None:
                return {"status": "ambiguous", "routeId": None, "routeName": None,
                        "isLavCordobaMalaga": False, "routeChoices": choices,
                        "upcomingStations": [], "stops": [], "pk": None,
                        "scenarioId": None, "scenarioName": None, "passedStation": None}
            _, raw_dist_m, best_rid, best_rinfo, best_idx = previous
        elif raw_dist_m <= 120.0:
            self._locked_route_id = best_rid

        # Match active scenario inside best_rid
        best_sc = None
        best_sc_detail = None
        if best_idx:
            now_wall = time.time()
            pre_scored: list[tuple[float, dict]] = []
            for sc in best_rinfo.get("scenarios", []):
                base_score = 5000.0
                if loco_tokens and any(tok in sc["hints"] for tok in loco_tokens):
                    base_score -= 1500.0
                if sc["saveMtime"] > 0 and (now_wall - sc["saveMtime"]) < 3600:
                    base_score -= 1800.0
                dt_sim = sim_seconds - sc["startTimeSec"]
                if abs(dt_sim) <= 300:
                    base_score -= 900.0
                elif 0 <= dt_sim <= 14400:
                    base_score -= 500.0
                elif abs(dt_sim) <= 1800:
                    base_score -= 250.0
                pre_scored.append((base_score, sc))

            pre_scored.sort(key=lambda item: item[0])
            best_sc_score = float("inf")
            for base_score, sc in pre_scored[:8]:
                sc_score = base_score
                det = self._get_scenario_detail(best_rinfo, sc, best_idx)
                if det:
                    dists = []
                    if det.get("startLat") is not None:
                        dists.append(_haversine_m(lat, lon, det["startLat"], det["startLon"]))
                    for sp_item in det.get("stops", []):
                        if sp_item.get("lat") is not None:
                            dists.append(_haversine_m(lat, lon, sp_item["lat"], sp_item["lon"]))
                    if dists:
                        d_min = min(dists)
                        if d_min <= 1500.0:
                            sc_score -= 1000.0
                        elif d_min <= 4000.0:
                            sc_score -= 400.0
                    if det.get("stops"):
                        sc_score -= 250.0
                if sc_score < best_sc_score:
                    best_sc_score = sc_score
                    best_sc = sc
                    best_sc_detail = det

        stations_src = best_idx["stations"] if best_idx else best_rinfo.get("dcsvStations", [])
        stops_list = (best_sc_detail or {}).get("stops", [])
        stop_station_names = {_norm_key(s["station"]) for s in stops_list if s.get("station")}

        has_heading = (abs(heading_x) > 0.01 or abs(heading_y) > 0.01) and abs(speed_kmh) > 2.0
        cos_lat = math.cos(math.radians(lat))

        upcoming_stations = []
        passed_station = None
        for st in stations_src:
            dx = math.radians(st["lon"] - lon) * cos_lat * 6371000.0
            dy = math.radians(st["lat"] - lat) * 6371000.0
            dist_m = math.hypot(dx, dy)
            if dist_m <= 180.0 and not passed_station:
                passed_station = st["name"]
            if dist_m > 35000.0:
                continue
            if has_heading:
                dot = dx * heading_x + dy * heading_y
                if dot < -120.0:
                    continue
            upcoming_stations.append({
                "name": st["name"],
                "distanceM": int(round(dist_m)),
                "lat": st["lat"],
                "lon": st["lon"],
                "isStop": _norm_key(st["name"]) in stop_station_names,
            })

        upcoming_stations.sort(key=lambda item: item["distanceM"])
        upcoming_stations = upcoming_stations[:15]

        stops_out = []
        topology_data = best_idx.get("topology") if best_idx else None
        topology = None
        if topology_data:
            cached = self._topology_graphs.get(best_rid)
            if cached is None or cached[0] is not topology_data:
                cached = (topology_data, RouteTopology(topology_data))
                self._topology_graphs[best_rid] = cached
            topology = cached[1]
        previous_marker = None
        for idx_s, s in enumerate(stops_list):
            d_m = None
            if s.get("lat") is not None and s.get("lon") is not None:
                d_m = int(round(_haversine_m(lat, lon, s["lat"], s["lon"])))
            matches = [m for m in (topology_data or {}).get("markers", [])
                       if _norm_key(m["name"]) == _norm_key(s["name"])]
            marker = matches[0] if len(matches) == 1 else None
            leg_distance = None
            if topology and marker and previous_marker:
                leg_distance = topology.distance(
                    previous_marker["ribbonId"], (previous_marker["startM"] + previous_marker["endM"]) / 2,
                    marker["ribbonId"], (marker["startM"] + marker["endM"]) / 2,
                )
            stops_out.append({
                "order": idx_s + 1,
                "name": s["name"],
                "station": s["station"],
                "dueTime": s["dueTime"],
                "durationSec": s["durationSec"],
                "timetabled": s["timetabled"],
                "distanceM": d_m,
                "marker": marker,
                "previousLegM": round(leg_distance, 1) if leg_distance is not None else None,
                "distanceSource": "structural_shortest_path" if leg_distance is not None else None,
            })
            previous_marker = marker

        pk_val = None
        if best_idx and best_idx.get("mileposts"):
            mps = sorted(
                best_idx["mileposts"],
                key=lambda mp: _haversine_m(lat, lon, mp["lat"], mp["lon"]),
            )
            if len(mps) >= 2:
                d0 = _haversine_m(lat, lon, mps[0]["lat"], mps[0]["lon"])
                d1 = _haversine_m(lat, lon, mps[1]["lat"], mps[1]["lon"])
                if d0 < 12000.0 and (d0 + d1) > 1.0:
                    w = d0 / (d0 + d1)
                    pk_val = round(mps[0]["km"] * (1.0 - w) + mps[1]["km"] * w, 3)
            elif len(mps) == 1:
                pk_val = mps[0]["km"]

        ctx = {
            "status": "indexing" if best_idx is None else "live",
            "routeChoices": choices if len(choices) > 1 else [],
            "routeId": best_rid,
            "routeName": best_rinfo["name"],
            "isLavCordobaMalaga": (best_rid == LAV_CORDOBA_MALAGA_ID),
            "trackDistM": round(raw_dist_m, 1),
            "pk": pk_val,
            "scenarioId": best_sc["scenarioId"] if best_sc else None,
            "scenarioName": best_sc["name"] if best_sc else None,
            "passedStation": passed_station,
            "upcomingStations": upcoming_stations,
            "stops": stops_out,
        }
        self._last_ctx = ctx
        return ctx
