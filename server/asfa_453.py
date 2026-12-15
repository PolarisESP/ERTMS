"""Motor ASFA Digital T120/T160 (CONV/AV) para Nivel 0 (Renfe 453 y trenes sin ASFA nativo).

Combina balizas reales (OnConsistMessage / AWS) con deteccion automatica sobre la via
mediante route_frame (Polaris_Signal / Polaris_SignalDist / limites) usando time.monotonic()
para temporizadores estables sin depender del reloj del escenario.
"""
from threading import RLock
from uuid import uuid4
import re
import time


ACKS = {
    "anuncio_parada": ("ap",),
    "parada_desviada": ("ap",),
    "anuncio_precaucion": ("prec",),
    "preanuncio": ("pre",),
    "l1": ("ap", "prec", "pre"),
    "lvi": ("ap", "prec"),
    "paso_nivel": ("pn",),
}


class Asfa453:
    def __init__(self):
        self.lock = RLock()
        self.identity = None

    def disconnect(self):
        with self.lock:
            self.identity = None

    def _begin(self, identity):
        self.identity = identity
        self.session = uuid4().hex
        self.active = True
        self.mode = "CONV"
        self.train_type = 120
        self.count = 0
        self.event = "none"
        self.source = None
        self.seq = None
        self.aws = None
        self.clock = time.monotonic()
        self.deadline = None
        self.keys = ()
        self.final = None
        self.control = None
        self.control_start_clock = None
        self.control_start_speed = 0.0
        self.trip = False
        self.last_specific = -100.0
        self.speed = 0.0
        self.rebase_until = -100.0
        self.aumento_used = False
        self.pn_active = False
        self.prev_sig_state = None
        self.prev_sig_dist = None
        self.prev_sig_armed_300 = False
        self.prev_lvi_armed = False

    def _target_for(self, key: str) -> int:
        if self.mode == "AV":
            if key == "ap":
                return 60 if self.control == "ap" else 100
            if key in ("prec", "pre"):
                return 100
            if key == "lvi":
                return 60
            return 80
        if key == "ap":
            return 60 if self.control == "ap" else 80
        if key == "prec":
            return 80
        if key == "pre":
            return 100
        if key == "lvi":
            return 60
        return 80

    def _receive(self, event, source, clock):
        if not self.active:
            return
        self.count += 1
        self.event = event
        self.source = source
        self.keys = ()
        self.deadline = None
        if self.trip:
            return
        if event in ACKS:
            self.keys = ACKS[event]
            self.deadline = clock + 3.2
        elif event in ("via_libre", "via_libre_condicional", "aws_clear"):
            self.control = None
            self.final = None
            self.control_start_clock = None
            self.aumento_used = False
            self.pn_active = False
        elif event in ("parada", "spad"):
            if clock <= self.rebase_until:
                self.control = "rebase"
                self.final = 40
                self.control_start_clock = clock
                self.control_start_speed = max(self.speed, 40.0)
            else:
                self.trip = True
                self.final = 0
                self.control_start_clock = None
        elif event == "previa_parada":
            self.control = event
            self.final = 60
            self.control_start_clock = clock
            self.control_start_speed = max(self.speed, 60.0)
        elif event == "aws_warning":
            self.keys = ("ap",)
            self.deadline = clock + 3.2

    def _track_virtual_beacons(self, packet, raw_clock):
        if not packet or not self.active:
            return
        sig = packet.get("signal") or {}
        sig_state = sig.get("state", "unknown")
        sig_dist = sig.get("distance")

        recent_physical = (raw_clock - self.last_specific) < 2.0

        # 1. Baliza previa virtual (~300 m antes de senal restrictiva)
        if isinstance(sig_dist, (int, float)) and sig_state in ("warning", "stop"):
            if not self.prev_sig_armed_300 and 70.0 <= sig_dist <= 320.0 and self.speed > 2.0:
                self.prev_sig_armed_300 = True
                if not recent_physical and not self.keys:
                    ev = "anuncio_parada" if sig_state == "warning" else "previa_parada"
                    self._receive(ev, "Vía (previa 300 m)", raw_clock)
            elif sig_dist > 370.0:
                self.prev_sig_armed_300 = False

            # 2. Paso por el pie de senal
            if (
                self.prev_sig_dist is not None
                and self.prev_sig_dist < 65.0
                and sig_dist > 120.0
                and self.speed > 1.5
            ):
                if not recent_physical:
                    if self.prev_sig_state == "stop":
                        self._receive("parada", "Vía (pie de señal)", raw_clock)
                    elif self.prev_sig_state == "warning":
                        self._receive("anuncio_parada", "Vía (pie de señal)", raw_clock)
                    elif self.prev_sig_state == "none":
                        self._receive("via_libre", "Vía (pie de señal)", raw_clock)
                self.prev_sig_armed_300 = False
        else:
            if (
                self.prev_sig_dist is not None
                and self.prev_sig_dist < 65.0
                and sig_state == "none"
                and self.speed > 1.5
                and not recent_physical
            ):
                if self.prev_sig_state == "stop":
                    self._receive("parada", "Vía (pie de señal)", raw_clock)
                elif self.prev_sig_state == "warning":
                    self._receive("anuncio_parada", "Vía (pie de señal)", raw_clock)
                else:
                    self._receive("via_libre", "Vía (pie de señal)", raw_clock)
            self.prev_sig_armed_300 = False

        self.prev_sig_state = sig_state
        self.prev_sig_dist = sig_dist if isinstance(sig_dist, (int, float)) else None

        # 3. Deteccion de reduccion brusca de limite de velocidad (LVI / CSV) a <= 300 m
        cur_limit = packet.get("speedLimit")
        limits = packet.get("limits") or []
        if isinstance(cur_limit, (int, float)) and limits:
            first = limits[0]
            nxt_spd = first.get("speed")
            nxt_dst = first.get("distance")
            if isinstance(nxt_spd, (int, float)) and isinstance(nxt_dst, (int, float)):
                if (cur_limit - nxt_spd) >= 30.0 and 80.0 <= nxt_dst <= 310.0 and self.speed > nxt_spd + 5.0:
                    if not self.prev_lvi_armed and not recent_physical and not self.keys:
                        self.prev_lvi_armed = True
                        self._receive("lvi", f"Vía (LVI {int(round(nxt_spd))})", raw_clock)
                elif nxt_dst > 360.0 or (cur_limit - nxt_spd) < 20.0:
                    self.prev_lvi_armed = False
        else:
            self.prev_lvi_armed = False

    def _current_curve_limit(self, raw_clock: float) -> float | None:
        if self.final is None:
            return None
        if self.control_start_clock is None:
            return float(self.final)
        elapsed = max(0.0, raw_clock - self.control_start_clock)
        ramp_s = 18.0 if self.mode == "AV" else 22.0
        if elapsed >= ramp_s or self.control_start_speed <= self.final:
            return float(self.final)
        frac = elapsed / ramp_s
        return self.control_start_speed - (self.control_start_speed - float(self.final)) * frac

    def update(self, loco, channels, route, context, virtual, speed):
        context = context or {}
        identity = (loco or "train", context.get("scenarioId"))
        raw_clock = time.monotonic()
        packet = route if route and route.get("status") == "live" else {}
        beacon = packet.get("baliza", {})
        aws = (channels.get("AWSClearCount"), channels.get("AWSWarnCount"))

        with self.lock:
            if self.identity != identity:
                self._begin(identity)
            self.clock = raw_clock
            self.speed = abs(speed)

            if self.deadline is not None and raw_clock >= self.deadline:
                self.trip = True
                self.keys = ()
                self.deadline = None

            seq = beacon.get("seq")
            received = seq is not None and self.seq is not None and seq != self.seq and seq > 0
            if received:
                event = beacon["state"]
                if not event.startswith("aws_"):
                    self.last_specific = raw_clock
                if not event.startswith("aws_") or (raw_clock - self.last_specific > 1.0 and not self.keys):
                    self._receive(event, "AWS" if event.startswith("aws_") else "Baliza", raw_clock)
            elif self.aws is not None and raw_clock - self.last_specific > 1.0 and not self.keys:
                for old, new, event in zip(reversed(self.aws), reversed(aws), ("aws_warning", "aws_clear")):
                    if old is not None and new is not None and new > old:
                        self._receive(event, "AWS", raw_clock)
                        break

            self._track_virtual_beacons(packet, raw_clock)

            self.seq = seq
            self.aws = aws

            v_curve = self._current_curve_limit(raw_clock)
            vel_ambar = False
            vel_rojo = False
            if self.active and not self.trip and v_curve is not None:
                if self.speed > v_curve + 5.0:
                    self.trip = True
                    self.keys = ()
                    self.deadline = None
                    vel_rojo = True
                elif self.speed > v_curve:
                    vel_rojo = True
                elif self.speed > max(0.0, v_curve - 3.0):
                    vel_ambar = True

            if self.trip:
                self.keys = ("rearme",) if self.speed < 0.8 else ()

            live = bool(packet)
            aspect = self.control if self.event == "l1" and not self.keys else self.event
            rec_remaining = max(0.0, self.deadline - raw_clock) if self.deadline is not None else 0.0
            rebase_active = raw_clock <= self.rebase_until
            is_453 = bool(re.search(r"traverso|(?<!\d)453(?!\d)", loco or "", re.I))

            return {
                "source": "453" if is_453 else "453",
                "active": self.active,
                "link": "baliza" if live else "aws" if any(v is not None for v in aws) else "none",
                "eventSource": self.source,
                "event": self.event,
                "eventCount": self.count,
                "eventId": f"{self.session}/{self.count}",
                "keys": list(self.keys),
                "finalSpeed": self.final,
                "vCurve": round(v_curve, 1) if v_curve is not None else None,
                "type": self.train_type,
                "mode": self.mode,
                "eficacia": self.active,
                "frenar": bool(self.trip or vel_rojo),
                "velAmbar": vel_ambar,
                "velRojo": vel_rojo,
                "intervencion": self.trip,
                "rearme": "rearme" in self.keys,
                "rebaseActive": rebase_active,
                "aumentoActive": self.aumento_used,
                "pnActive": self.pn_active,
                "recRemaining": round(rec_remaining, 2),
                "verde": self.active and aspect in ("via_libre", "via_libre_condicional", "anuncio_precaucion", "prec", "aws_clear"),
                "amarillo": self.active and aspect in ("anuncio_parada", "anuncio_precaucion", "preanuncio", "parada_desviada", "ap", "prec", "pre", "lvi", "aws_warning"),
                "rojo": self.active and aspect in ("previa_parada", "parada", "spad"),
            }

    def acknowledge(self, event_id, key):
        with self.lock:
            if self.identity is None:
                return False

            if key == "conex":
                self.active = not self.active
                if not self.active:
                    self.trip = False
                    self.keys = ()
                    self.deadline = None
                    self.control = None
                    self.final = None
                    self.control_start_clock = None
                return True

            if not self.active:
                return False

            if key == "modo":
                self.mode = "AV" if self.mode == "CONV" else "CONV"
                self.train_type = 160 if self.mode == "AV" else 120
                return True

            if key == "rebase":
                if self.speed <= 40.0:
                    self.rebase_until = time.monotonic() + 15.0
                    self.control = "rebase"
                    self.final = 40
                    self.control_start_clock = time.monotonic()
                    self.control_start_speed = max(self.speed, 40.0)
                    return True
                return False

            if key == "aumento":
                if self.final is not None and self.final >= 60 and not self.aumento_used:
                    self.final = min(140, int(self.final) + 20)
                    self.aumento_used = True
                    return True
                return False

            if key == "alarma":
                return True

            if key == "rearme":
                if self.trip and self.speed < 0.8:
                    self.trip = False
                    self.control = None
                    self.final = None
                    self.control_start_clock = None
                    self.keys = ()
                    self.deadline = None
                    self.aumento_used = False
                    return True
                return False

            if event_id != f"{self.session}/{self.count}" or key not in self.keys:
                return False

            target = self._target_for(key)
            self.final = target
            self.control = key
            self.control_start_clock = time.monotonic()
            self.control_start_speed = max(self.speed, float(target))
            if key == "pn":
                self.pn_active = True
            self.keys = ()
            self.deadline = None
            return True
