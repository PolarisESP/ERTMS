"""Decode committed PlayerEngine observations; distance is in metres and speed in km/h."""
from math import isfinite


class RouteReader:
    def __init__(self):
        self.loco = None
        self.sequence = None
        self.last_update = 0
        self.last_step = 0
        self.frame = None
        self.traveled_since_commit = 0.0

    def read(self, loco, channels, before, after, now, speed_kmh=0.0):
        if loco != self.loco:
            self.__init__()
            self.loco = loco
        if before == after and before > 0 and before != self.sequence:
            if self.sequence is not None:
                prev_frame = self.frame
                next_frame = decode(channels, after)
                if prev_frame is not None:
                    # Suavizar pequeñas diferencias de distancia entre commits de Lua y la integración a 60 Hz
                    prev_limits = prev_frame.get("limits") or []
                    for i, entry in enumerate(next_frame.get("limits") or []):
                        if i < len(prev_limits) and abs(prev_limits[i]["speed"] - entry["speed"]) < 0.5:
                            if abs(prev_limits[i]["distance"] - entry["distance"]) < 8.0:
                                entry["distance"] = prev_limits[i]["distance"] * 0.7 + entry["distance"] * 0.3
                    prev_sig = prev_frame.get("signal") or {}
                    next_sig = next_frame.get("signal") or {}
                    if (
                        prev_sig.get("state") == next_sig.get("state")
                        and isinstance(prev_sig.get("distance"), (int, float))
                        and isinstance(next_sig.get("distance"), (int, float))
                        and abs(prev_sig["distance"] - next_sig["distance"]) < 8.0
                    ):
                        next_sig["distance"] = prev_sig["distance"] * 0.7 + next_sig["distance"] * 0.3
                self.frame = next_frame
                self.last_update = now
                self.last_step = now
                self.traveled_since_commit = 0.0
            self.sequence = before
        if self.frame is not None and now - self.last_update > 5.0:
            return {"status": "stale", "sequence": self.sequence, "limits": [],
                    "speedLimit": None, "signal": {"state": "unknown"},
                    "baliza": {"seq": 0, "code": 0, "state": "none"}}
        if self.frame is None:
            return None
        dt = now - self.last_step
        self.last_step = now
        if 0 < dt < 0.3 and now - self.last_update < 0.5 and abs(speed_kmh) > 0.8:
            ds = min((abs(speed_kmh) / 3.6) * dt, max(0.0, 25.0 - self.traveled_since_commit))
            if ds > 0:
                self.traveled_since_commit += ds
                for entry in self.frame["limits"]:
                    entry["distance"] = max(0.0, entry["distance"] - ds)
                sig_dist = self.frame["signal"].get("distance")
                if isinstance(sig_dist, (int, float)):
                    self.frame["signal"]["distance"] = max(0.0, sig_dist - ds)
        return {
            "status": self.frame["status"],
            "sequence": self.frame["sequence"],
            "limits": [dict(e) for e in self.frame["limits"]],
            "speedLimit": self.frame["speedLimit"],
            "signal": dict(self.frame["signal"]),
            "baliza": dict(self.frame.get("baliza", {"seq": 0, "code": 0, "state": "none"})),
        }


BALIZA_STATES = {
    0: "none",
    1: "via_libre",
    2: "via_libre_condicional",
    3: "anuncio_parada",
    4: "anuncio_precaucion",
    5: "preanuncio",
    6: "parada",
    7: "spad",
    8: "aws_warning",
    9: "aws_clear",
    10: "l1",
    11: "previa_parada",
    12: "parada_desviada",
    13: "paso_nivel",
    14: "unknown",
}


def decode(channels, sequence):
    def value(key, maximum):
        number = channels.get("Polaris_" + key)
        return number if number is not None and isfinite(number) and 0 <= number <= maximum else None

    speed_limit = value("Limit", 600) or None
    raw_limits = []
    for index in range(1, 4):
        speed = value(f"NextLimit{index}", 600)
        distance = value(f"NextDist{index}", 10000)
        if speed and distance:
            raw_limits.append({"speed": speed, "distance": distance})
    limits = _clean_limits(raw_limits, speed_limit)
    state = {1: "none", 2: "end_of_track", 3: "warning", 4: "stop"}.get(value("Signal", 4), "unknown")
    signal = {"state": state}
    if state in ("warning", "stop"):
        distance = value("SignalDist", 10000)
        if distance is None:
            signal = {"state": "unknown"}
        else:
            aspect = value("Aspect", 256)
            signal.update(distance=distance, aspect=aspect - 1 if aspect else None)
    elif state == "end_of_track":
        distance = value("SignalDist", 10000)
        if distance is not None and distance > 0:
            signal["distance"] = distance
    b_seq = int(round(value("BalizaSeq", 65000) or 0))
    b_code = int(round(value("BalizaCode", 16) or 0))
    baliza = {
        "seq": b_seq,
        "code": b_code,
        "state": BALIZA_STATES.get(b_code, "unknown"),
    }
    return {"status": "live", "sequence": sequence, "limits": limits,
            "speedLimit": speed_limit, "signal": signal, "baliza": baliza}


def _clean_limits(raw_limits, current_limit):
    """Filter duplicate consecutive speed limits and short track-seam glitches."""
    items = list(raw_limits)
    while True:
        changed = False
        cleaned = []
        for idx, entry in enumerate(items):
            prev_spd = cleaned[-1]["speed"] if cleaned else current_limit
            if prev_spd is not None and abs(entry["speed"] - prev_spd) < 0.5:
                changed = True
                continue
            if idx + 1 < len(items) and prev_spd is not None:
                nxt = items[idx + 1]
                span = nxt["distance"] - entry["distance"]
                upward_blip = (
                    span < 35.0
                    and entry["speed"] > prev_spd + 0.5
                    and nxt["speed"] < entry["speed"] - 0.5
                )
                short_revert = span < 15.0 and abs(nxt["speed"] - prev_spd) < 0.5
                if upward_blip or short_revert:
                    changed = True
                    continue
            cleaned.append(entry)
        items = cleaned
        if not changed:
            break
    return items
