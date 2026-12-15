"""
RailDriver Bridge v2 — Perfiles S103 / BR407 / TGV + OCR inteligente y BlockSpeed
"""

import ctypes, json, os, sys, time, threading, re, math
from ctypes import wintypes
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from route_api import RouteReader
from asfa_453 import Asfa453
from route_sync import RouteSyncManager

try:
    import numpy as np
    NP_OK = True
except ImportError:
    np = None
    NP_OK = False

# =============================================================================
# 1. EVITAR CRASHEOS EN PYINSTALLER (--noconsole)
# =============================================================================
class DummyFile(object):
    def write(self, x): pass
    def flush(self): pass

if sys.stdout is None: sys.stdout = DummyFile()
if sys.stderr is None: sys.stderr = DummyFile()

# =============================================================================
# 2. RUTAS PORTABLES
# =============================================================================
if getattr(sys, 'frozen', False):
    BASE_DIR = os.path.dirname(sys.executable)
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))

CONFIG_FILE = os.path.join(BASE_DIR, "config.json")

# =============================================================================
# IMPORTACIONES DE LIBRERÍAS
# =============================================================================
try:
    import mss; MSS_OK = True
except ImportError:
    MSS_OK = False

try:
    from PIL import Image, ImageOps; PIL_OK = True
except ImportError:
    PIL_OK = False

try:
    import cv2; CV2_OK = True
except ImportError:
    CV2_OK = False

try:
    import pytesseract
    _TESS_PATHS = [
        os.path.join(BASE_DIR, "tesseract", "tesseract.exe"),
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Programs\Tesseract-OCR\tesseract.exe"),
    ]
    for _p in _TESS_PATHS:
        if os.path.isfile(_p):
            pytesseract.pytesseract.tesseract_cmd = _p
            break
    TESS_OK = True
except ImportError:
    TESS_OK = False

try:
    import ddddocr
    _dddd_ocr = ddddocr.DdddOcr(show_ad=False)
except Exception:
    _dddd_ocr = None

def get_dpi_scale():
    try:
        import ctypes as ct
        ct.windll.shcore.SetProcessDpiAwareness(2)
        hdc = ct.windll.user32.GetDC(0)
        dpi = ct.windll.gdi32.GetDeviceCaps(hdc, 88)
        ct.windll.user32.ReleaseDC(0, hdc)
        return dpi / 96.0
    except Exception:
        return 1.0

DPI_SCALE = get_dpi_scale()
HTTP_PORT = 8085
REFRESH_HZ = 60

COMMON_DLL_PATHS = [
    r"C:\Program Files (x86)\Steam\steamapps\common\RailWorks\plugins\RailDriver64.dll",
    r"C:\Program Files\Steam\steamapps\common\RailWorks\plugins\RailDriver64.dll",
    r"D:\Steam\steamapps\common\RailWorks\plugins\RailDriver64.dll",
    r"D:\SteamLibrary\steamapps\common\RailWorks\plugins\RailDriver64.dll",
    r"E:\Steam\steamapps\common\RailWorks\plugins\RailDriver64.dll",
    r"E:\SteamLibrary\steamapps\common\RailWorks\plugins\RailDriver64.dll",
    r"F:\Steam\steamapps\common\RailWorks\plugins\RailDriver64.dll",
    r"F:\SteamLibrary\steamapps\common\RailWorks\plugins\RailDriver64.dll",
]

TRAIN_PROFILES = {
    "S103": {
        "speed":        ["SpeedometerKPH", "vSpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"],
        "target_speed": ["LZB_VZiel", "VZiel", "LZBVZiel", "ZielGeschwindigkeit", "LZB_TargetSpeed", "MFD1_Speedo_Bug"],
        "target_dist":  ["ERTMS_NextSigDist", "LZBLED", "MFD1_LZB_Distance", "DistanceToTarget", "DistanceToGo", "RawTargetDistance", "TargetDistance"],
        "speed_limit":  ["LineSpeed", "SpeedLimit", "MaxSpeed"],
        "atf_speed":    ["VSoll", "ATFSpeedLimit"],
        "throttle":     ["VirtualThrottle", "SimpleThrottle", "Throttle", "Regulator", "PowerHandle"],
        "brake":        ["VirtualBrake", "TrainBrakeControl", "TrainBrake", "BrakeForce", "Brake"],
        "warning34":    ["Sifa_LM", "VigilLight", "VigilAlarm", "VigilReset", "AWS", "Vigilance", "VigilanceAlarm", "DSD"],
        "warning35":    ["EmergencyBrake", "TPWS", "Emergency"],
        "etcs_active":  ["LZB_LM_U", "LZBActive", "ETCSMode", "ATCMode", "ATCActive", "ETCSActive", "LZB_LM_B"],
        "eoa":          ["LZB_LM_Ende", "LZBEnding", "EOA", "EndOfAuthority", "EndOfSupervision"],
        "tc26":         ["PantographControl", "TrainControl26", "CabControl26"],
        "door_left":    ["DoorsOpenCloseLeft", "DoorLeft", "LeftDoor", "DoorL"],
        "door_right":   ["DoorsOpenCloseRight", "DoorRight", "RightDoor", "DoorR"],
        "ocr_permitted": True,
        "dist_scale":   100,
    },
    "BR407": {
        "speed":        ["SpeedometerKPH", "vSpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"],
        "target_speed": ["LZB_VZiel", "VZiel", "LZBVZiel", "ZielGeschwindigkeit", "LZB_TargetSpeed", "MFD1_Speedo_Bug"],
        "target_dist":  ["ERTMS_NextSigDist", "LZBLED", "MFD1_LZB_Distance", "DistanceToTarget", "DistanceToGo", "RawTargetDistance", "TargetDistance"],
        "speed_limit":  ["LineSpeed", "SpeedLimit", "MaxSpeed"],
        "atf_speed":    ["VSoll", "ATFSpeedLimit"],
        "throttle":     ["VirtualThrottle", "Throttle", "Regulator", "PowerHandle", "SimpleThrottle"],
        "brake":        ["VirtualBrake", "TrainBrakeControl", "BrakeForce", "Brake", "TrainBrake"],
        "warning34":    ["Sifa_LM", "VigilAlarm", "AWS", "DSD", "Vigilance"],
        "warning35":    ["Notbremse", "EmergencyBrake", "TPWS", "Emergency"],
        "etcs_active":  ["LZB_LM_U", "ETCSMode", "ATCActive", "ETCSActive", "ATCMode", "LZB_LM_B"],
        "eoa":          ["LZB_LM_Ende", "EOA", "EndOfAuthority", "EndOfSupervision"],
        "tc26":         ["PantographControl", "CabControl26", "TrainControl26"],
        "door_left":    ["DoorsOpenCloseLeft", "DoorLeft", "LeftDoor"],
        "door_right":   ["DoorsOpenCloseRight", "DoorRight", "RightDoor"],
        "ocr_permitted": True,
        "dist_scale":   100,
    },
    "TGV": {
        "speed":        ["SpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"],
        "target_speed": [],  
        "target_dist":  [],  
        "speed_limit":  ["TVM_BlockSpeed"],
        "tvm_display":  ["TVM_Display"], # <--- AÑADIDA LA VARIABLE MÁGICA
        "throttle":     ["VirtualThrottle", "Throttle", "Regulator", "PowerHandle", "SimpleThrottle"],
        "brake":        ["VirtualBrake", "TrainBrakeControl", "BrakeForce", "Brake", "TrainBrake"],
        "warning34":    ["Sifa_LM", "VigilAlarm", "AWS", "DSD", "Vigilance"],
        "warning35":    ["Notbremse", "EmergencyBrake", "TPWS", "Emergency"],
        "etcs_active":  ["TVM_Active", "ETCSMode", "ATCActive", "ETCSActive", "ATCMode"],
        "eoa":          ["TVM_Ending", "EOA", "EndOfAuthority", "EndOfSupervision"],
        "tc26":         ["PantographControl", "CabControl26", "TrainControl26"],
        "door_left":    ["DoorsOpenCloseLeft", "DoorLeft", "LeftDoor"],
        "door_right":   ["DoorsOpenCloseRight", "DoorRight", "RightDoor"],
        "ocr_permitted": False, # <--- APAGAMOS EL OCR PARA EL TGV (Ya no hace falta)
    },
    "S100": {
        "speed":        ["SpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"],
        "target_speed": [],
        "target_dist":  [],
        "speed_limit":  ["TVM_BlockSpeed", "LineSpeed", "SpeedLimit"],
        "atf_speed":    ["AFB_Speed", "VSoll", "ATFSpeedLimit"],
        "tvm_display":  ["TVM_Display"],
        "throttle":     ["Regulator", "SimpleThrottle", "VirtualThrottle", "Throttle"],
        "brake":        ["VirtualBrake", "TrainBrakeControl", "TrainBrake"],
        "warning34":    ["VigilAlarm", "AWS", "DSD", "Vigilance"],
        "warning35":    ["EmergencyBrake", "TPWS", "Emergency"],
        "etcs_active":  ["TVM_Active", "ETCSMode", "ETCSActive"],
        "eoa":          ["TVM_Ending", "EOA", "EndOfAuthority", "EndOfSupervision"],
        "tc26":         ["PantographControl", "ForwardPantographControl", "BackPantographControl"],
        "door_left":    ["DoorsOpenCloseLeft", "DoorsManualLeft", "DoorLeft"],
        "door_right":   ["DoorOpenCloseRight", "DoorsOpenCloseRight", "DoorsManualRight", "DoorRight"],
        "ocr_permitted": False,
    },
    "S102": {
        "speed":        ["SpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"],
        "target_speed": [],
        "target_dist":  [],
        "speed_limit":  ["LineSpeed", "SpeedLimit", "MaxSpeed"],
        "atf_speed":    ["SpeedSet", "VSoll", "ATFSpeedLimit"],
        "throttle":     ["Regulator", "SimpleThrottle", "VirtualThrottle", "Throttle"],
        "brake":        ["TrainBrakeControl", "VirtualBrake", "TrainBrake"],
        "warning34":    ["AWS", "VigilAlarm", "DSD", "Vigilance"],
        "warning35":    ["EmergencyBrake", "TPWS", "Emergency"],
        "etcs_active":  ["ETCSMode", "ETCSActive", "LZBActive"],
        "eoa":          ["EOA", "EndOfAuthority", "EndOfSupervision"],
        "tc26":         ["PantographControl"],
        "door_left":    ["DoorsOpenCloseLeft", "DoorLeft"],
        "door_right":   ["DoorsOpenCloseRight", "DoorRight"],
        "ocr_permitted": False,
    },
    "S112": {
        "speed":        ["SpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"],
        "target_speed": [],
        "target_dist":  [],
        "speed_limit":  ["LineSpeed", "SpeedLimit", "MaxSpeed"],
        "atf_speed":    ["SpeedSet", "VSoll", "ATFSpeedLimit"],
        "throttle":     ["Regulator", "SimpleThrottle", "VirtualThrottle", "Throttle"],
        "brake":        ["TrainBrakeControl", "VirtualBrake", "TrainBrake"],
        "warning34":    ["AWS", "VigilAlarm", "DSD", "Vigilance"],
        "warning35":    ["EmergencyBrake", "TPWS", "Emergency"],
        "etcs_active":  ["ETCSMode", "ETCSActive", "LZBActive"],
        "eoa":          ["EOA", "EndOfAuthority", "EndOfSupervision"],
        "tc26":         ["PantographControl"],
        "door_left":    ["DoorsOpenCloseLeft", "DoorLeft"],
        "door_right":   ["DoorsOpenCloseRight", "DoorRight"],
        "ocr_permitted": False,
    },
    "S130": {
        "speed":        ["SpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"],
        "target_speed": [],
        "target_dist":  [],
        "speed_limit":  ["LineSpeed", "SpeedLimit", "MaxSpeed"],
        "atf_speed":    ["SpeedSet", "VSoll", "ATFSpeedLimit"],
        "throttle":     ["Regulator", "SimpleThrottle", "VirtualThrottle", "Throttle"],
        "brake":        ["TrainBrakeControl", "VirtualBrake", "TrainBrake"],
        "warning34":    ["AWS", "VigilAlarm", "DSD", "Vigilance"],
        "warning35":    ["EmergencyBrake", "TPWS", "Emergency"],
        "etcs_active":  ["ETCSMode", "ETCSActive", "LZBActive"],
        "eoa":          ["EOA", "EndOfAuthority", "EndOfSupervision"],
        "tc26":         ["PantographControl"],
        "door_left":    ["DoorsOpenCloseLeft", "DoorLeft"],
        "door_right":   ["DoorsOpenCloseRight", "DoorRight"],
        "ocr_permitted": False,
    },
}

VIRTUAL_CHANNELS = {
    "latitude":400, "longitude":401, "lat":400, "lon":401,
    "fuel":402,     "tunnel":403,    "gradient":404,  "heading":405,
    "time_h":406,   "time_m":407,    "time_s":408,   "simTime":408,
}

dll_state = {
    "connected": False, "loco": "", "channels": {}, "virtual": {},
    "floats": [0.0]*500, "all_floats": [],
}
dll_lock = threading.Lock()
cmd_lock = threading.Lock()
PENDING_EBI_COMMAND = {"active": None}
PENDING_SBI_COMMAND = {"active": None}
PENDING_ASFA_COMMAND = {"action": None, "value": 1.0}
asfa_453 = Asfa453()

ASFA_CONTROL_ALIASES = {
    "rec": ("asfa_bt_rec", "asfa_bt_rec_panel", "asfadbt01", "awsreset"),
    "rearme": ("asfa_bt_rearme", "asfadbt02"),
    "rebase": ("asfa_bt_rebase", "asfadbt03"),
    "aumento": ("asfadbt04",),
    "modo": ("asfadbt05", "asfa_bt_modo"),
    "conex": ("asfa_bt_conex", "asfa on off", "asfadcontrol1"),
    "alarma": ("asfa_bt_alarma", "asfadbt06"),
}


def extract_asfa_telemetry(channels, route_frame):
    """Unify native ASFA Digital/Analog controls (447, Civia) and Polaris beacon captures (453/all)."""
    baliza = route_frame.get("baliza") if isinstance(route_frame, dict) else None
    if "ASFADbt01" in channels or "ASFADcontrol1" in channels:
        bt_lights = {f"bt{i}": float(channels.get(f"ASFADbtluz{i}", 0.0)) > 0.5 for i in range(1, 14)}
        return {
            "source": "447_digital",
            "active": float(channels.get("ASFADcontrol1", 0.0)) > 0.5 or float(channels.get("ASFA_BT_CONEX", 0.0)) > 0.5,
            "intervencion": float(channels.get("ASFA_INTERVENCION", 0.0)) > 0.5,
            "velAmbar": float(channels.get("LED_VEL_AMBAR", 0.0)) > 0.5,
            "velRojo": float(channels.get("LED_VEL_ROJO", 0.0)) > 0.5,
            "luzVelo": float(channels.get("ASFADbtVELO_LUZ", 0.0)) > 0.5,
            "lights": {
                "luz2": float(channels.get("ASFAD_LUZ2", 0.0)) > 0.5,
                "luz3": float(channels.get("ASFAD_LUZ3", 0.0)) > 0.5,
                "luz4": float(channels.get("ASFAD_LUZ4", 0.0)) > 0.5,
                "luz5": float(channels.get("ASFAD_LUZ5", 0.0)) > 0.5,
                **bt_lights,
            },
            "baliza": baliza,
        }
    if "ASFA_BT_CONEX" in channels or "ASFA_LUZ_EFICACIA" in channels:
        return {
            "source": "447_analog",
            "active": float(channels.get("ASFA_LUZ_CONEX", channels.get("ASFA_LUZ_EFICACIA", 0.0))) > 0.5,
            "eficacia": float(channels.get("ASFA_LUZ_EFICACIA", 0.0)) > 0.5,
            "verde": float(channels.get("ASFA_LUZ_VERDE", 0.0)) > 0.5,
            "roja": float(channels.get("ASFA_LUZ_ROJA", 0.0)) > 0.5,
            "frenar": float(channels.get("ASFA_LUZ_FRENAR", 0.0)) > 0.5,
            "alarma": float(channels.get("ASFA_LUZ_ALARMA", 0.0)) > 0.5,
            "rearme": float(channels.get("ASFA_LUZ_REARME", 0.0)) > 0.5,
            "rec": float(channels.get("ASFA_LUZ_REC", 0.0)) > 0.5,
            "rebauto": float(channels.get("ASFA_LUZ_REBAUTO", 0.0)) > 0.5,
            "beep": float(channels.get("ASFA_BEEP", 0.0)),
            "intervencion": float(channels.get("ASFA_INTERVENCION", 0.0)) > 0.5,
            "baliza": baliza,
        }
    if "ASFA ON OFF" in channels or "sobrevelocidad1" in channels:
        return {
            "source": "civia",
            "active": float(channels.get("ASFA ON OFF", 0.0)) > 0.5,
            "diaNoche": float(channels.get("ASFA dia/noche", 0.0)) > 0.5,
            "verde": float(channels.get("verde", 0.0)) > 0.5,
            "amarillo": float(channels.get("amarillo", 0.0)) > 0.5,
            "rojo": float(channels.get("rojo", 0.0)) > 0.5,
            "freno": float(channels.get("freno", 0.0)) > 0.5,
            "sobrevelocidad1": float(channels.get("sobrevelocidad1", 0.0)) > 0.5,
            "sobrevelocidad2": float(channels.get("sobrevelocidad2", 0.0)) > 0.5,
            "pasoNivel": float(channels.get("Pasonivel", 0.0)) > 0.5,
            "desviada": float(channels.get("desviada", 0.0)) > 0.5,
            "baliza": baliza,
        }
    return {
        "source": "baliza" if (baliza and baliza.get("seq", 0) > 0) else "none",
        "active": False,
        "baliza": baliza,
    }

ocr_state = {
    "permitted_speed": 0.0,
    "signal_distance": 3000.0,
    "signal_aspect": "GREEN",
    "hud_detected": False,
    "connected": False,
    "region": None,
    "region_signal": None,
    "region_speed": None,
    "user_enabled": True,
    "raw_text": ""
}
_ocr_candidate = {"value": None, "count": 0}
_OCR_CONFIRM_TICKS = 1   
ocr_lock = threading.Lock()

_trigger_ocr_cfg = False
CUSTOM_TRAIN_STATE = {}

# =============================================================================
# SEÑALIZACIÓN ERTMS VÍA 1 & HORIZONTE DE AUTORIZACIÓN (MA) EN NIVEL 1
# =============================================================================
SIGNAL_STATE_TRACKER = {
    "active": False,
    "signal_state": "UNKNOWN",
    "target_speed": 0.0,
    "distance_to_signal": 0.0,
    "initial_distance": 0.0,
    "last_seq": -1,
    "last_sim_time": None,
    "last_wall_time": None,
    "source": "INIT",
    "trip": False,
    "client_data": "",
    "ssp_ahead": [],
    "hud_detected": False,
    "last_hud_seen_time": 0.0,
    "last_ocr_dist": None,
}
signal_lock = threading.Lock()

# Pasos de velocidad anunciados por baliza/marcador (client_data)
BALISE_ANNOUNCED_SSP = []

def parse_client_speed_data(cdata, current_speed_limit):
    """
    Parsea strings de marcadores/balizas tipo 'SpeedDec:120:1000', 'SpeedInc:160', 'SpeedDec:800', etc.
    Retorna {'speed': int, 'distance': float} o None.
    """
    if not cdata:
        return None
    lower = str(cdata).lower()
    is_dec = "speeddec" in lower
    is_inc = "speedinc" in lower
    if not (is_dec or is_inc):
        return None

    tokens = [t.strip() for t in str(cdata).split(":") if t.strip()]
    num_tokens = []
    for tok in tokens:
        try:
            num_tokens.append(float(tok))
        except ValueError:
            pass

    if len(num_tokens) >= 2:
        s_val, d_val = num_tokens[0], num_tokens[1]
        if s_val > 400 and d_val <= 400:
            s_val, d_val = d_val, s_val
        return {"speed": int(round(s_val)), "distance": float(d_val)}
    elif len(num_tokens) == 1:
        val = num_tokens[0]
        if val <= 350:
            return {"speed": int(round(val)), "distance": 1000.0}
        else:
            ref_spd = current_speed_limit if current_speed_limit > 0 else 120.0
            new_spd = (ref_spd + 40) if is_inc else max(30, ref_spd - 40)
            return {"speed": int(round(new_spd)), "distance": float(val)}
    return None

# =============================================================================
# AUTO-APRENDIZAJE DEL PERFIL ESTÁTICO DE VELOCIDAD (SSP)
# =============================================================================
SSP_FILE = os.path.join(BASE_DIR, "ssp_aprendido.json")

def load_ssp():
    if os.path.isfile(SSP_FILE):
        try:
            with open(SSP_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    return data
        except Exception:
            pass
    return []

def save_ssp(ssp_list):
    try:
        with open(SSP_FILE, "w", encoding="utf-8") as f:
            json.dump(ssp_list, f, indent=2)
    except Exception:
        pass

SSP_DATABASE = load_ssp()

SSP_STATE = {
    "prev_lat": 0.0,
    "prev_lon": 0.0,
    "heading_x": 0.0,
    "heading_y": 0.0,
    "last_line_speed": None,
}

def get_ssp_ahead(curr_lat, curr_lon, hx, hy, ma_dist):
    results = []

    # 1. Puntos anunciados por balizas/marcadores (client_data)
    with signal_lock:
        for b_entry in BALISE_ANNOUNCED_SSP:
            b_dst = float(b_entry.get("distance", 0.0))
            b_spd = int(b_entry.get("speed", 0))
            if 5.0 < b_dst <= ma_dist and b_spd > 0:
                results.append({
                    "distance": int(round(b_dst)),
                    "speed": b_spd
                })

    # 2. Puntos aprendidos por GPS y rumbo de vía (ssp_aprendido.json)
    if curr_lat != 0.0 and curr_lon != 0.0 and (abs(hx) > 0.01 or abs(hy) > 0.01):
        cos_phi = math.cos(math.radians(curr_lat))
        for entry in SSP_DATABASE:
            elat = entry.get("lat", 0.0)
            elon = entry.get("lon", 0.0)
            espd = entry.get("speed", 0)
            ehx = entry.get("heading_x", 0.0)
            ehy = entry.get("heading_y", 0.0)

            # Distancia métrica plana
            dx = math.radians(elon - curr_lon) * cos_phi * 6371000.0
            dy = math.radians(elat - curr_lat) * 6371000.0

            # Distancia longitudinal de avance (a lo largo del rumbo)
            forward_dist = dx * hx + dy * hy

            # Distancia transversal (desviación lateral respecto a la vía)
            cross_dist = abs(-dx * hy + dy * hx)

            # Concordancia de rumbo (mismo sentido de avance)
            dot_dir = hx * ehx + hy * ehy

            if 5.0 < forward_dist <= ma_dist and cross_dist < 40.0 and dot_dir > 0.5:
                results.append({
                    "distance": int(round(forward_dist)),
                    "speed": int(espd)
                })

    # Ordenar por distancia más próxima
    results.sort(key=lambda x: x["distance"])

    # Deduplicar puntos a menos de 30 metros entre sí
    dedup = []
    for r in results:
        if not dedup or abs(r["distance"] - dedup[-1]["distance"]) > 30:
            dedup.append(r)

    return dedup

def _discover_steam_railworks_roots():
    """Locate RailWorks folders from Windows Registry, Steam libraryfolders.vdf, and common drives."""
    roots = []
    seen = set()

    def _add(p):
        if not p:
            return
        norm = os.path.normpath(p)
        low = norm.lower()
        if low not in seen and os.path.isdir(norm):
            seen.add(low)
            roots.append(norm)

    steam_dirs = []
    try:
        import winreg
        for hive, subkey in (
            (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam"),
        ):
            try:
                with winreg.OpenKey(hive, subkey) as key:
                    for val_name in ("SteamPath", "InstallPath"):
                        try:
                            val, _ = winreg.QueryValueEx(key, val_name)
                            if val and os.path.isdir(val):
                                steam_dirs.append(os.path.normpath(val))
                        except OSError:
                            pass
            except OSError:
                pass
    except Exception:
        pass

    for sdir in steam_dirs:
        _add(os.path.join(sdir, "steamapps", "common", "RailWorks"))
        vdf = os.path.join(sdir, "steamapps", "libraryfolders.vdf")
        if os.path.isfile(vdf):
            try:
                with open(vdf, "r", encoding="utf-8", errors="ignore") as f:
                    for m in re.finditer(r'"path"\s+"([^"]+)"', f.read()):
                        lib = m.group(1).replace("\\\\", "\\")
                        _add(os.path.join(lib, "steamapps", "common", "RailWorks"))
            except Exception:
                pass

    for dll_cand in COMMON_DLL_PATHS:
        _add(os.path.dirname(os.path.dirname(os.path.abspath(dll_cand))))
    return roots


def get_railworks_root(dll_path=None):
    if dll_path and os.path.isfile(dll_path):
        plugins_dir = os.path.dirname(os.path.abspath(dll_path))
        rw_dir = os.path.dirname(plugins_dir)
        if os.path.isdir(rw_dir):
            return rw_dir
    for rw_dir in _discover_steam_railworks_roots():
        if os.path.isfile(os.path.join(rw_dir, "plugins", "RailDriver64.dll")):
            return rw_dir
    for rw_dir in _discover_steam_railworks_roots():
        return rw_dir
    return None

TVM_MAP = {
    1: (0, 'warning'),
    2: (60, 'warning'),     3: (80, 'warning'),     4: (130, 'warning'),    5: (160, 'warning'),
    6: (170, 'warning'),    7: (200, 'warning'),    8: (220, 'warning'),    9: (230, 'warning'),    10: (270, 'warning'),
    11: (0, 'warning'),
    12: (60, 'execution'),  13: (80, 'execution'),  14: (130, 'execution'), 15: (160, 'execution'),
    16: (170, 'execution'), 17: (200, 'execution'), 18: (220, 'execution'), 19: (230, 'execution'), 20: (270, 'execution'),
    21: (160, 'execution'), 22: (170, 'execution'), 23: (200, 'execution'), 24: (220, 'execution'),
    25: (230, 'execution'), 26: (270, 'execution'), 27: (300, 'execution'), 28: (320, 'execution')
}

def resolve(channels, name_list):
    for n in name_list:
        if n in channels:
            return float(channels[n])
    return 0.0

def resolve_with_name(channels, names):
    """Return (value, matched_key) for the first positive/non-zero key, or (0.0, None)."""
    for name in names:
        if name in channels:
            val = float(channels[name])
            if val > 0.0:
                return val, name
    for name in names:
        if name in channels:
            return float(channels[name]), name
    return 0.0, None


def decode_lzb_distance(channels, keys, allow_digits=False, dist_scale=1):
    """Decode LZB/target distance to metres without mis-scaling metre-native channels."""
    if allow_digits:
        d1000 = float(channels.get("TargetDistanceDigits1000", 0.0))
        d100 = float(channels.get("TargetDistanceDigits100", 0.0))
        if ("TargetDistanceDigits1000" in channels and d1000 > 0) or ("TargetDistanceDigits100" in channels and d100 > 0):
            return max(0.0, d1000) * 1000.0 + max(0.0, d100) * 100.0

    val, matched_key = resolve_with_name(channels, keys)
    if val <= 0.0:
        return 0.0
    if matched_key in ("RawTargetDistance", "TargetDistance", "DistanceToTarget", "DistanceToGo"):
        return float(val)
    if val > 350.0:
        return float(val)
    if matched_key in ("LZBLED", "MFD1_LZB_Distance") and (dist_scale == 100 or "LZBOnOff" in channels):
        return float(val) * 100.0
    if val > 1.0:
        return float(val) * 100.0
    return float(val) * 4000.0


def build_train_data(profile_name, profile, channels, ocr_vp=0.0, ocr_connected=False, ocr_user_enabled=True, route_frame=None):
    if not channels or not dll_state.get("connected", False):
        return {
            "speed":        0.0,
            "target_speed": 0.0,
            "target_dist":  0.0,
            "speed_limit":  0.0,
            "throttle":     0.0,
            "brake":        0.0,
            "warning34":    0.0,
            "warning35":    0.0,
            "etcs_active":  0.0,
            "eoa":          0.0,
            "tc26":         0.0,
            "door_left":    0.0,
            "door_right":   0.0,
            "fs_mode":      False,
            "end_of_supervision": False,
            "uses_ocr_permitted": False,
            "lzb_state":    0.0,
            "lzb_u":        0.0,
            "lzb_b":        0.0,
            "lzb_ende":     0.0,
            "transition_announced": False,
            "transition_type": "NONE",
            "lzb_active":   False,
            "lzb_vziel":    0.0,
            "lzb_led":      0.0,
            "vsoll":        0.0,
            "signal_active": False,
            "signal_state": "NONE",
            "signal_target_speed": 0.0,
            "signal_distance": 0.0,
            "signal_trip": False,
            "ma_distance": 0.0,
            "ssp_ahead": [],
        }

    with signal_lock:
        sig_active = SIGNAL_STATE_TRACKER["active"]
        sig_trip   = SIGNAL_STATE_TRACKER["trip"]
        sig_state  = SIGNAL_STATE_TRACKER["signal_state"]
        sig_tgt    = SIGNAL_STATE_TRACKER["target_speed"]
        sig_dst    = round(SIGNAL_STATE_TRACKER["distance_to_signal"], 1)
        sig_cdata  = SIGNAL_STATE_TRACKER.get("client_data", "")
        ssp_ahead  = list(SIGNAL_STATE_TRACKER.get("ssp_ahead", []))

    target_speed = resolve(channels, profile.get("target_speed", []))
    target_dist  = resolve(channels, profile.get("target_dist", []))
    block_speed  = resolve(channels, profile.get("speed_limit", [])) # Ahora es estrictamente el BlockSpeed
    speed_limit  = float(block_speed) if block_speed > 0 else 0.0
    atf_speed    = 0.0
    
    # Prioridad: velocímetro continuo en coma flotante para evitar saltos por pasos enteros (SpeedH/SpeedU)
    speed_channel_val = None
    for k in profile.get("speed", []):
        if k in channels:
            speed_channel_val = abs(float(channels[k]))
            break
    digits_speed = (float(channels["SpeedH"]) * 100.0 + float(channels["SpeedU"])) if ("SpeedH" in channels and "SpeedU" in channels) else None
    if speed_channel_val is not None and not (speed_channel_val < 0.1 and digits_speed is not None and digits_speed > 1.5):
        current_speed = speed_channel_val
    elif digits_speed is not None:
        current_speed = digits_speed
    else:
        current_speed = resolve(channels, profile.get("speed", []))

    if abs(current_speed) < 0.8:
        current_speed = 0.0

    dist_scale = profile.get("dist_scale", 1)
    target_dist = target_dist * dist_scale

    # Canales e indicadores LZB globales
    _global_dist_keys = ["LZBLED", "MFD1_LZB_Distance", "DistanceToTarget", "DistanceToGo", "RawTargetDistance", "TargetDistance"]
    lzb_led_val, _ = resolve_with_name(channels, _global_dist_keys)
    raw_dist = decode_lzb_distance(channels, _global_dist_keys)

    raw_vziel = resolve(channels, ["LZB_VZiel", "VZiel", "LZBVZiel", "ZielGeschwindigkeit", "LZB_TargetSpeed", "MFD1_Speedo_Bug"])
    raw_vsoll = resolve(channels, profile.get("atf_speed", []) + ["VSoll", "ATFSpeedLimit", "RawSpeedTarget", "TargetSpeed"])
    if raw_vsoll > 0:
        atf_speed = float(raw_vsoll)
    lzb_u = resolve(channels, ["LZB_LM_U"])
    sg_lzb = resolve(channels, ["SG_Lzb_State"])
    lzb_b = resolve(channels, ["LZB_LM_B"])
    lzb_g = resolve(channels, ["LZB_LM_G"])
    lzb_active = bool(raw_dist > 0 or lzb_u > 0.5 or sg_lzb >= 2.0 or lzb_b > 0.5 or lzb_g > 0.5)

    # -----------------------------------------------------------
    # TGV CON TELEMETRÍA NATIVA (TVM_Display) - ¡CERO OCR!
    # -----------------------------------------------------------
    if profile_name == "TGV":
        if "tgv" not in CUSTOM_TRAIN_STATE:
            CUSTOM_TRAIN_STATE["tgv"] = {
                "curve_active": False,
                "dmi_limit": block_speed if block_speed > 0 else 0.0,
                "target_speed": block_speed if block_speed > 0 else 0.0,
                "fake_dist": 99999.0,
                "drop_time": 0.0,
                "last_time": time.time(),
                "prev_tvm_val": -1
            }
        
        state = CUSTOM_TRAIN_STATE["tgv"]
        now = time.time()
        dt = now - state["last_time"]
        state["last_time"] = now
        
        # Leer el valor nativo del juego (0-28)
        raw_tvm_val = int(resolve(channels, profile.get("tvm_display", [])))
        
        # Filtro Anti-Parpadeo
        if raw_tvm_val == 0 and state["prev_tvm_val"] != -1:
            tvm_val = state["prev_tvm_val"]
        else:
            tvm_val = raw_tvm_val
            
        # Diccionario TVM: Extraemos la velocidad y el tipo (aviso o ejecución)
        tvm_speed, tvm_type = TVM_MAP.get(tvm_val, (block_speed, 'execution'))
        
        # 1. EJECUCIÓN (Verde o Negro) -> SIN CURVA. Confianza ciega en BlockSpeed.
        if tvm_type == 'execution':
            state["curve_active"] = False
            state["fake_dist"] = 99999.0
            state["dmi_limit"] = block_speed     # Muestra exactamente lo que diga el TVM_BlockSpeed
            state["target_speed"] = block_speed
            
        # 2. AVISO (Rombos/Camel) -> CREAR CURVA (Solo si es un aviso nuevo)
        elif tvm_type == 'warning':
            if tvm_val != state["prev_tvm_val"]:
                state["curve_active"] = True
                state["target_speed"] = tvm_speed
                state["dmi_limit"] = block_speed # El límite real sigue siendo el alto por ahora
                state["drop_time"] = now + 5.0   # Damos 5 segundos antes de caer
                
                # Física de frenado (0.6 m/s2)
                v1_ms = current_speed / 3.6
                v2_ms = tvm_speed / 3.6
                if v1_ms > v2_ms:
                    req_dist = ((v1_ms**2) - (v2_ms**2)) / (2 * 0.6)
                else:
                    req_dist = 2000.0
                state["fake_dist"] = req_dist + (v1_ms * 5.0) + 300.0 

        state["prev_tvm_val"] = tvm_val
        
        # 3. ACTUALIZAR LA DISTANCIA DE FRENADO
        if state["curve_active"]:
            if now >= state["drop_time"]: 
                state["fake_dist"] -= ((current_speed / 3.6) * dt)
                
            # Si se acaba la distancia simulada, forzamos la bajada de límite
            if state["fake_dist"] <= 0:
                state["fake_dist"] = 0.0
                state["curve_active"] = False
                state["dmi_limit"] = state["target_speed"]
                state["fake_dist"] = 99999.0

        # Enviar al DMI
        speed_limit = state["dmi_limit"]
        target_speed = state["target_speed"]
        target_dist = state["fake_dist"]

        # Supervisión de Señalización ERTMS Vía 1 para TGV
        if sig_trip:
            state["target_speed"] = 0.0
            target_speed = 0.0
            target_dist = 0.0
            speed_limit = 0.0
        elif sig_active:
            if sig_state in ["CAUTION", "YELLOW", "RED_APPROACH"]:
                target_speed = sig_tgt
                target_dist = sig_dst
            elif sig_state == "GREEN":
                reductions = [s for s in ssp_ahead if s["speed"] < speed_limit and s["distance"] <= sig_dst]
                if reductions:
                    target_speed = float(reductions[0]["speed"])
                    target_dist = float(reductions[0]["distance"])
                elif not state.get("curve_active", False):
                    target_speed = speed_limit
                    target_dist = 0.0

    # -----------------------------------------------------------
    # OTROS TRENES (S103 / BR407 con telemetría LZB/ETCS nativa)
    # -----------------------------------------------------------
    else:
        if profile_name not in CUSTOM_TRAIN_STATE:
            CUSTOM_TRAIN_STATE[profile_name] = {
                "line_speed": 0.0,
                "target_speed": 0.0,
                "target_dist": 0.0,
                "last_target": 0.0,
            }
        state = CUSTOM_TRAIN_STATE[profile_name]

        # 1. Distancia al objetivo nativa (dígitos S103 solo con LZB activo, RawTargetDistance en metros, LZBLED en hectómetros)
        lzb_act_raw = resolve(channels, ["LZBActive", "LZBEnable"])
        has_lzb_flag = ("LZBActive" in channels or "LZBEnable" in channels)
        has_lzb_switch = ("LZBOnOff" in channels)
        lzb_switch_on = float(channels.get("LZBOnOff", 0.0)) > 0.5
        lzb_enabled = (not has_lzb_flag or lzb_act_raw > 0.5) and (not has_lzb_switch or lzb_switch_on)
        lzb_dist_keys = ["RawTargetDistance", "TargetDistance", "LZBLED", "MFD1_LZB_Distance", "DistanceToTarget", "DistanceToGo"]
        lzb_led_val, _ = resolve_with_name(channels, lzb_dist_keys)
        raw_dist = decode_lzb_distance(channels, lzb_dist_keys, allow_digits=lzb_enabled, dist_scale=profile.get("dist_scale", 1)) if lzb_enabled else 0.0

        # 2. Indicadores LZB de estado y restricciones
        lzb_b    = resolve(channels, ["LZB_LM_B"])                 # Curva de frenado activa (Bremsung)
        lzb_g    = resolve(channels, ["LZB_LM_G"])                 # Anuncio de reducción de velocidad (Geschwindigkeit)
        lzb_h    = resolve(channels, ["LZB_LM_H"])                 # Halt (meta = 0 km/h)
        lzb_v40  = resolve(channels, ["LZB_LM_V40", "LZB_LM_E40"]) # Meta = 40 km/h
        lzb_ende = resolve(channels, ["LZB_LM_Ende"])              # Fin de LZB / EOA
        atf_speed = raw_vsoll if raw_vsoll > 0 else 0.0
        raw_vziel = resolve(channels, ["LZB_VZiel", "VZiel", "LZBVZiel", "ZielGeschwindigkeit", "LZB_TargetSpeed", "MFD1_Speedo_Bug"])
        if lzb_enabled and "TargetSpeed100" in channels and float(channels["TargetSpeed100"]) >= 0:
            raw_vziel = float(channels["TargetSpeed100"]) * 100.0 + max(0.0, float(channels.get("TargetSpeed10", 0.0))) * 10.0 + max(0.0, float(channels.get("TargetSpeed1", 0.0)))

        lzb_u    = resolve(channels, ["LZB_LM_U"])
        sg_lzb   = resolve(channels, ["SG_Lzb_State"])

        if (has_lzb_flag and lzb_act_raw < 0.5) or (has_lzb_switch and not lzb_switch_on):
            lzb_active = False
        else:
            lzb_active = bool(lzb_act_raw > 0.5 or raw_dist > 0 or lzb_u > 0.5 or sg_lzb >= 2.0 or lzb_b > 0.5 or lzb_g > 0.5)

        # 3. Mantener y actualizar la velocidad máxima de línea de la infraestructura
        track_limit = resolve(channels, ["LineSpeed", "SpeedLimit", "MaxSpeed"])
        route_limit = (
            float(round(route_frame["speedLimit"]))
            if isinstance(route_frame, dict) and route_frame.get("status") == "live" and route_frame.get("speedLimit")
            else 0.0
        )
        with ocr_lock:
            ocr_val = float(ocr_state.get("permitted_speed", 0.0)) if ocr_state.get("user_enabled", True) else 0.0

        if route_limit > 0:
            line_speed = route_limit
        elif ocr_val > 0:
            line_speed = float(round(ocr_val))
        elif track_limit > 0:
            line_speed = float(round(track_limit))
        else:
            line_speed = 0.0
        state["line_speed"] = line_speed

        # 4. Determinar velocidad objetivo y límite de supervisión
        # Hay objetivo restrictivo SOLAMENTE si raw_vziel es menor que la velocidad de línea
        has_target = lzb_active and (lzb_h > 0.5 or (0 <= raw_vziel < line_speed) or lzb_v40 > 0.5 or lzb_ende > 0.5)

        if has_target:
            target_dist = raw_dist if raw_dist > 0 else 4000.0
            if lzb_h > 0.5:
                # Señal en parada / Halt (meta 0 km/h)
                state["target_speed"] = 0.0
                state["last_target"] = 0.0
            elif lzb_v40 > 0.5:
                state["target_speed"] = 40.0
                state["last_target"] = 40.0
            elif lzb_ende > 0.5:
                state["target_speed"] = 160.0 if line_speed > 160.0 else 0.0
                state["last_target"] = state["target_speed"]
            elif 0 <= raw_vziel < line_speed:
                state["target_speed"] = float(raw_vziel)
                state["last_target"] = float(raw_vziel)
            else:
                state["target_speed"] = line_speed
                target_dist = 0.0
        else:
            state["target_speed"] = line_speed
            target_dist = 0.0

        # Supervisión de velocidad: NO ligar al ATF (VSoll).
        # En LZB, si la lámpara Bremsung (B) está encendida y hay curva de frenado LZB activa:
        if lzb_active and (lzb_b > 0.5) and (0 < raw_vsoll < line_speed):
            speed_limit = float(round(raw_vsoll))
        else:
            speed_limit = line_speed

        # Supervisión de Señalización ERTMS Vía 1 (Balizas ASFA/ETCS y señales Camber)
        if sig_trip:
            state["target_speed"] = 0.0
            state["last_target"] = 0.0
            target_dist = 0.0
            speed_limit = 0.0
        elif sig_active:
            if sig_state in ["CAUTION", "YELLOW", "RED_APPROACH"]:
                state["target_speed"] = sig_tgt
                state["last_target"] = sig_tgt
                target_dist = sig_dst
            elif sig_state == "GREEN":
                # Comprobar si hay una reducción de velocidad aprendida (SSP) por delante dentro de la MA
                reductions = [s for s in ssp_ahead if s["speed"] < line_speed and s["distance"] <= sig_dst]
                if reductions:
                    state["target_speed"] = float(reductions[0]["speed"])
                    state["last_target"] = float(reductions[0]["speed"])
                    target_dist = float(reductions[0]["distance"])
                elif not has_target:
                    state["target_speed"] = line_speed
                    target_dist = 0.0

        target_speed = state["target_speed"]

    warning35_val = resolve(channels, profile.get("warning35", []))
    if sig_trip:
        warning35_val = 1.0

    etcs_active = resolve(channels, profile.get("etcs_active", []))
    if resolve(channels, ["SG_Lzb_State"]) >= 2.0 or resolve(channels, ["LZB_LM_U"]) > 0.5 or sig_active:
        etcs_active = 1.0

    eoa = resolve(channels, profile.get("eoa", []))
    if lzb_active and resolve(channels, ["LZB_LM_Ende"]) > 0.5:
        eoa = 1.0

    lzb_state = resolve(channels, ["SG_Lzb_State"])
    lzb_u     = resolve(channels, ["LZB_LM_U"])
    lzb_b     = resolve(channels, ["LZB_LM_B"])
    lzb_ende  = resolve(channels, ["LZB_LM_Ende"])
    
    # Anuncios de transición de nivel nativos según la API (solo válidos si LZB está transmitiendo):
    transition_announced = bool(lzb_active and ((lzb_state == 1.0) or (lzb_state == 3.0) or (lzb_ende > 0.5)))
    transition_type = ("EOA" if (lzb_ende > 0.5 or lzb_state == 3.0) else ("STM_ENTRY" if (lzb_state == 1.0) else "NONE")) if lzb_active else "NONE"

    return {
        "speed":        current_speed,
        "target_speed": target_speed,
        "target_dist":  target_dist,
        "speed_limit":  speed_limit,
        "atf_speed":    atf_speed,
        "throttle":     resolve(channels, profile.get("throttle", [])),
        "brake":        resolve(channels, profile.get("brake", [])),
        "warning34":    resolve(channels, profile.get("warning34", [])),
        "warning35":    warning35_val,
        "etcs_active":  etcs_active,
        "eoa":          eoa,
        "tc26":         resolve(channels, profile.get("tc26", [])),
        "door_left":    resolve(channels, profile.get("door_left", [])),
        "door_right":   resolve(channels, profile.get("door_right", [])),
        "fs_mode":                (etcs_active > 0.5) or sig_active,
        "end_of_supervision":     eoa > 0.5,
        "uses_ocr_permitted":     profile.get("ocr_permitted", False),
        "lzb_state":              lzb_state,
        "lzb_u":                  lzb_u,
        "lzb_b":                  lzb_b,
        "lzb_ende":               lzb_ende,
        "transition_announced":   transition_announced,
        "transition_type":        transition_type,
        "lzb_active":             lzb_active,
        "lzb_vziel":              raw_vziel,
        "lzb_led":                raw_dist,
        "vsoll":                  raw_vsoll,
        "signal_active":          sig_active,
        "signal_state":           sig_state,
        "signal_target_speed":    sig_tgt,
        "signal_distance":        sig_dst,
        "signal_trip":            sig_trip,
        "ma_distance":            sig_dst,
        "client_data":            sig_cdata,
        "ssp_ahead":              ssp_ahead,
    }

def load_config():
    if os.path.isfile(CONFIG_FILE):
        try:
            with open(CONFIG_FILE) as f: return json.load(f)
        except Exception: pass
    return {}

def save_config(patch):
    c = load_config(); c.update(patch)
    with open(CONFIG_FILE, "w") as f: json.dump(c, f, indent=2)

def ask_user_for_dll():
    try:
        import tkinter as tk
        from tkinter import filedialog, messagebox
        root = tk.Tk(); root.withdraw(); root.attributes('-topmost', True)
        messagebox.showinfo("DMI ETCS",
            "No se encontro RailDriver64.dll.\nSelecciona el archivo.\n"
            "Normalmente en: ...\\RailWorks\\plugins\\RailDriver64.dll")
        path = filedialog.askopenfilename(
            title="Selecciona RailDriver64.dll",
            filetypes=[("RailDriver DLL","RailDriver64.dll"),("DLL","*.dll"),("Todos","*.*")],
            initialdir=r"C:\Program Files (x86)\Steam\steamapps\common\RailWorks\plugins"
        )
        root.destroy(); return path if path else None
    except Exception: return None

def find_dll():
    saved = load_config().get("raildriver_dll","")
    if saved and os.path.isfile(saved): return saved
    for rw_dir in _discover_steam_railworks_roots():
        cand = os.path.join(rw_dir, "plugins", "RailDriver64.dll")
        if os.path.isfile(cand):
            save_config({"raildriver_dll": cand})
            return cand
    chosen = ask_user_for_dll()
    if chosen and os.path.isfile(chosen): save_config({"raildriver_dll":chosen}); return chosen
    return None

def load_dll(path):
    os.chdir(os.path.dirname(os.path.abspath(path)))
    try: dll = ctypes.CDLL(path)
    except OSError: return None
    dll.SetRailSimConnected.argtypes    = [ctypes.c_bool];   dll.SetRailSimConnected.restype    = None
    dll.SetRailDriverConnected.argtypes = [ctypes.c_bool];   dll.SetRailDriverConnected.restype = None
    dll.GetRailSimConnected.argtypes    = [];                 dll.GetRailSimConnected.restype    = ctypes.c_bool
    dll.GetLocoName.argtypes            = [];                 dll.GetLocoName.restype            = ctypes.c_char_p
    dll.GetControllerList.argtypes      = [];                 dll.GetControllerList.restype      = ctypes.c_char_p
    dll.GetControllerValue.argtypes     = [ctypes.c_int, ctypes.c_int]
    dll.GetControllerValue.restype      = ctypes.c_float
    dll.SetControllerValue.argtypes     = [ctypes.c_int, ctypes.c_float]
    dll.SetControllerValue.restype      = None
    return dll

def get_names(dll):
    raw = dll.GetControllerList()
    if not raw: return []
    return raw.decode("utf-8", errors="replace").rstrip("::").split("::")

_LEGACY_SLOTS = {
    11:["SpeedometerKPH","SpeedoKPH","CabSpeedKPH","SpeedometerMPH"],
    3: ["VSoll","TargetSpeed","RawSpeedTarget","PermittedSpeed","ATCSpeed"],
    4: ["RawTargetDistance","DistanceToTarget","DistanceToGo","TargetDistance"],
    12:["SpeedLimit","LineSpeed","MaxSpeed","ATFSpeedLimit"],
    16:["VirtualThrottle","SimpleThrottle","Throttle","Regulator","PowerHandle"],
    20:["VirtualBrake","TrainBrakeControl","TrainBrake","BrakeForce","Brake"],
    34:["VigilLight","VigilAlarm","VigilReset","AWS","Vigilance","VigilanceAlarm","DSD"],
    35:["EmergencyBrake","TPWS","Emergency"],
    36:["LZBActive","ETCSMode","ATCMode","ATCActive","ETCSActive"],
    37:["LZBEnding","EOA","EndOfAuthority","EndOfSupervision"],
    26:["PantographControl","TrainControl26","CabControl26"],
    59:["DoorsOpenCloseLeft","DoorLeft","LeftDoor","DoorL"],
    60:["DoorsOpenCloseRight","DoorRight","RightDoor","DoorR"],
}

def automap_floats(names, channels):
    floats = [0.0]*500
    nl = {n.lower():n for n in names}
    for slot, pats in _LEGACY_SLOTS.items():
        for p in pats:
            m = nl.get(p.lower())
            if m and m in channels: floats[slot] = channels[m]; break
    if "speedh" in nl and "speedu" in nl:
        floats[11] = float(channels.get(nl["speedh"], 0.0)) * 100.0 + float(channels.get(nl["speedu"], 0.0))
    if abs(floats[11]) < 0.8:
        floats[11] = 0.0
    return floats

def is_railworks_process_alive():
    try:
        from ctypes import wintypes
        class PROCESSENTRY32(ctypes.Structure):
            _fields_ = [
                ('dwSize', wintypes.DWORD),
                ('cntUsage', wintypes.DWORD),
                ('th32ProcessID', wintypes.DWORD),
                ('th32DefaultHeapID', ctypes.c_size_t),
                ('th32ModuleID', wintypes.DWORD),
                ('cntThreads', wintypes.DWORD),
                ('th32ParentProcessID', wintypes.DWORD),
                ('pcPriClassBase', wintypes.LONG),
                ('dwFlags', wintypes.DWORD),
                ('szExeFile', ctypes.c_char * 260)
            ]
        kernel32 = ctypes.windll.kernel32
        hSnapshot = kernel32.CreateToolhelp32Snapshot(0x00000002, 0)
        if hSnapshot == -1 or not hSnapshot:
            return True
        entry = PROCESSENTRY32()
        entry.dwSize = ctypes.sizeof(PROCESSENTRY32)
        alive = False
        targets = ("railworks.exe", "railworks64.exe", "railworksdx12_64.exe")
        if kernel32.Process32First(hSnapshot, ctypes.byref(entry)):
            while True:
                exe_name = entry.szExeFile.decode('latin1', errors='ignore').lower()
                if exe_name in targets:
                    alive = True
                    break
                if not kernel32.Process32Next(hSnapshot, ctypes.byref(entry)):
                    break
        kernel32.CloseHandle(hSnapshot)
        return alive
    except Exception:
        return True

route_sync_mgr = None

def reader_loop(dll, rw_root=None):
    global route_sync_mgr
    route_reader = RouteReader()
    if not rw_root:
        rw_root = get_railworks_root()
    route_sync_mgr = RouteSyncManager(rw_root)
    baliza_path = os.path.join(rw_root, "ertms_baliza.json") if rw_root else "ertms_baliza.json"
    interval = 1.0 / REFRESH_HZ
    proc_check_time = 0
    rw_alive = False
    last_connected_at = 0.0
    err_log_path = os.path.join(os.environ.get("LOCALAPPDATA", BASE_DIR), "ERTMS", "bridge_error.log")
    last_err_ts = 0.0
    cached_names = []
    cached_names_loco = None
    cached_names_at = 0.0
    while True:
        t_start = time.perf_counter()
        try:
            now = time.time()
            if now - proc_check_time >= 1.0:
                rw_alive = is_railworks_process_alive()
                proc_check_time = now

            if rw_alive and dll.GetRailSimConnected():
                last_connected_at = now
                loco_raw = dll.GetLocoName()
                loco     = loco_raw.decode(errors="replace") if loco_raw else ""
                if not cached_names or loco != cached_names_loco or (now - cached_names_at) >= 2.0:
                    cached_names = get_names(dll)
                    cached_names_loco = loco
                    cached_names_at = now
                names = cached_names
                with cmd_lock:
                    ebi_cmd = PENDING_EBI_COMMAND["active"]
                    PENDING_EBI_COMMAND["active"] = None
                    sbi_cmd = PENDING_SBI_COMMAND["active"]
                    PENDING_SBI_COMMAND["active"] = None
                    asfa_action = PENDING_ASFA_COMMAND["action"]
                    asfa_value = PENDING_ASFA_COMMAND["value"]
                    PENDING_ASFA_COMMAND["action"] = None
                if ebi_cmd is not None or sbi_cmd is not None or asfa_action is not None:
                    nl_cmd = {n.lower(): idx for idx, n in enumerate(names)}
                    if ebi_cmd is True:
                        for cname in ("notbremse", "emergencybrake", "tpws", "emergency", "virtualbrake", "trainbrakecontrol"):
                            if cname in nl_cmd:
                                dll.SetControllerValue(nl_cmd[cname], 1.0)
                        for tname in ("virtualthrottle", "simplethrottle", "throttle", "regulator"):
                            if tname in nl_cmd:
                                dll.SetControllerValue(nl_cmd[tname], 0.0)
                    elif ebi_cmd is False:
                        for cname in ("notbremse", "emergencybrake", "tpws", "emergency", "virtualbrake", "trainbrakecontrol"):
                            if cname in nl_cmd:
                                dll.SetControllerValue(nl_cmd[cname], 0.0)
                    if sbi_cmd is True and ebi_cmd is not True:
                        # Pre-intervención SBI: corta tracción sin alterar el mando manual de freno
                        for tname in ("virtualthrottle", "simplethrottle", "throttle", "regulator"):
                            if tname in nl_cmd:
                                dll.SetControllerValue(nl_cmd[tname], 0.0)
                    if asfa_action:
                        for cname in ASFA_CONTROL_ALIASES.get(asfa_action, ()):
                            if cname in nl_cmd:
                                dll.SetControllerValue(nl_cmd[cname], float(asfa_value))
                seq_index = names.index("Polaris_Sequence") if "Polaris_Sequence" in names else None
                before = dll.GetControllerValue(seq_index, 0) if seq_index is not None else 0
                channels = {n: float(dll.GetControllerValue(i,0)) for i,n in enumerate(names)}
                after = dll.GetControllerValue(seq_index, 0) if seq_index is not None else 0
                virtual  = {k: float(dll.GetControllerValue(v,0)) for k,v in VIRTUAL_CHANNELS.items()}
                
                # Velocidad física real continua en km/h (evita tirones de dígitos enteros SpeedH/SpeedU)
                digits_speed = (float(channels["SpeedH"]) * 100.0 + float(channels["SpeedU"])) if ("SpeedH" in channels and "SpeedU" in channels) else None
                phys_channel_val = None
                for k in ("SpeedometerKPH", "vSpeedometerKPH", "SpeedoKPH", "CabSpeedKPH"):
                    if k in channels:
                        phys_channel_val = abs(float(channels[k]))
                        break
                if phys_channel_val is not None and not (phys_channel_val < 0.1 and digits_speed is not None and digits_speed > 1.5):
                    phys_speed = phys_channel_val
                elif digits_speed is not None:
                    phys_speed = digits_speed
                else:
                    phys_speed = 0.0
                if abs(phys_speed) < 0.8:
                    phys_speed = 0.0

                route_frame = route_reader.read(loco, channels, before, after, time.monotonic(), phys_speed)

                current_sim_time = float(virtual.get("simTime", virtual.get("time_s", 0.0)))
                now_wall = time.time()
                curr_lat = float(virtual.get("lat", virtual.get("latitude", 0.0)))
                curr_lon = float(virtual.get("lon", virtual.get("longitude", 0.0)))

                # -------------------------------------------------------------
                # Cálculo continuo del vector de rumbo del tren con GPS
                # -------------------------------------------------------------
                if curr_lat != 0.0 and curr_lon != 0.0:
                    if SSP_STATE["prev_lat"] != 0.0 and SSP_STATE["prev_lon"] != 0.0:
                        phi_m = math.radians((curr_lat + SSP_STATE["prev_lat"]) / 2.0)
                        p_dx = math.radians(curr_lon - SSP_STATE["prev_lon"]) * math.cos(phi_m) * 6371000.0
                        p_dy = math.radians(curr_lat - SSP_STATE["prev_lat"]) * 6371000.0
                        dist_moved = math.hypot(p_dx, p_dy)
                        if dist_moved >= 2.0:
                            SSP_STATE["heading_x"] = p_dx / dist_moved
                            SSP_STATE["heading_y"] = p_dy / dist_moved
                            SSP_STATE["prev_lat"] = curr_lat
                            SSP_STATE["prev_lon"] = curr_lon
                    else:
                        SSP_STATE["prev_lat"] = curr_lat
                        SSP_STATE["prev_lon"] = curr_lon

                # -------------------------------------------------------------
                # Requisito 2: Auto-aprendizaje de velocidades de vía (SSP)
                # -------------------------------------------------------------
                current_line_speed = 0.0
                if isinstance(route_frame, dict) and route_frame.get("status") == "live" and route_frame.get("speedLimit"):
                    current_line_speed = float(round(route_frame["speedLimit"]))
                if current_line_speed <= 0:
                    for k in ["LineSpeed", "SpeedLimit", "MaxSpeed"]:
                        if k in channels and float(channels[k]) > 0:
                            current_line_speed = float(round(channels[k]))
                            break

                if current_line_speed <= 0:
                    with ocr_lock:
                        if ocr_state.get("user_enabled", True) and float(ocr_state.get("permitted_speed", 0.0)) > 0:
                            current_line_speed = float(round(ocr_state["permitted_speed"]))

                if current_line_speed > 0:
                    if SSP_STATE["last_line_speed"] is not None and current_line_speed != SSP_STATE["last_line_speed"]:
                        prev_spd = SSP_STATE["last_line_speed"]
                        new_spd = current_line_speed
                        hx = SSP_STATE["heading_x"]
                        hy = SSP_STATE["heading_y"]

                        if phys_speed > 5.0 and curr_lat != 0.0 and curr_lon != 0.0 and (abs(hx) > 0.01 or abs(hy) > 0.01):
                            is_dup = False
                            for entry in SSP_DATABASE:
                                phi_m = math.radians((curr_lat + entry["lat"]) / 2.0)
                                edx = math.radians(entry["lon"] - curr_lon) * math.cos(phi_m) * 6371000.0
                                edy = math.radians(entry["lat"] - curr_lat) * 6371000.0
                                edist = math.hypot(edx, edy)
                                if edist < 20.0 and abs(entry["speed"] - new_spd) < 1.0:
                                    dot = hx * entry.get("heading_x", 0.0) + hy * entry.get("heading_y", 0.0)
                                    if dot > 0.7:
                                        is_dup = True
                                        break

                            if not is_dup:
                                entry = {
                                    "lat": round(curr_lat, 7),
                                    "lon": round(curr_lon, 7),
                                    "speed": int(new_spd),
                                    "prev_speed": int(prev_spd),
                                    "heading_x": round(hx, 4),
                                    "heading_y": round(hy, 4),
                                    "timestamp": round(time.time(), 1)
                                }
                                # Auto-aprendizaje desactivado para evitar envenenar el SSP con ruido OCR
                                # SSP_DATABASE.append(entry)
                                # save_ssp(SSP_DATABASE)

                    SSP_STATE["last_line_speed"] = current_line_speed

                # -------------------------------------------------------------
                # Supervisión Nativa de Semáforos (Hook RailDriver 50Hz)
                # -------------------------------------------------------------
                raw_sig_dist   = float(channels.get("ERTMS_NextSigDist", 0.0))
                raw_sig_state  = int(round(channels.get("ERTMS_NextSigState", 0)))
                raw_sig_aspect = int(round(channels.get("ERTMS_NextSigAspect", 0)))

                # Telemetría nativa del tren (LZB / GetNextRestrictiveSignal de la locomotora)
                raw_target_dist = float(channels.get("RawTargetDistance", 0.0))
                raw_target_spd  = float(channels.get("RawSpeedTarget", 0.0))
                lzb_h           = float(channels.get("LZB_LM_H", 0.0))
                lzb_g           = float(channels.get("LZB_LM_G", 0.0))
                lzb_b           = float(channels.get("LZB_LM_B", 0.0))

                has_native_signal_hook = False
                lzb_enabled_in_cab = (
                    ("LZBActive" not in channels or float(channels.get("LZBActive", 0.0)) > 0.5)
                    and ("LZBOnOff" not in channels or float(channels.get("LZBOnOff", 0.0)) > 0.5)
                )

                # Caso 0: Telemetría directa de escenario Polaris (playerRoute live)
                if isinstance(route_frame, dict) and route_frame.get("status") == "live":
                    has_native_signal_hook = True
                    pr_sig = route_frame.get("signal") or {}
                    pr_state = pr_sig.get("state", "unknown")
                    pr_dist = pr_sig.get("distance")
                    pr_aspect = pr_sig.get("aspect")
                    pr_spd = route_frame.get("speedLimit")
                    eff_line = float(round(pr_spd)) if (pr_spd and pr_spd > 0) else (float(current_line_speed) if current_line_speed > 0 else 300.0)
                    with signal_lock:
                        SIGNAL_STATE_TRACKER["active"] = True
                        SIGNAL_STATE_TRACKER["source"] = "PLAYER_ROUTE"
                        SIGNAL_STATE_TRACKER["hud_detected"] = False
                        if pr_state == "stop" and pr_dist is not None:
                            lzb_clear_in_cab = (
                                lzb_enabled_in_cab
                                and float(channels.get("LZB_LM_H", 0.0)) < 0.5
                                and (float(channels.get("VSoll", 0.0)) > 0.0 or float(channels.get("LZB_LM_U", 0.0)) > 0.5)
                            )
                            SIGNAL_STATE_TRACKER["signal_state"] = "RED_APPROACH"
                            SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = max(0.0, float(pr_dist))
                            SIGNAL_STATE_TRACKER["initial_distance"] = max(0.0, float(pr_dist))
                            SIGNAL_STATE_TRACKER["trip"] = (not lzb_clear_in_cab and 0.05 < float(pr_dist) <= 2.0 and phys_speed > 2.0)
                        elif pr_state == "end_of_track":
                            SIGNAL_STATE_TRACKER["signal_state"] = "RED_APPROACH"
                            SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                            eff_dist = max(0.0, float(pr_dist)) if pr_dist is not None else 0.0
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = eff_dist
                            SIGNAL_STATE_TRACKER["initial_distance"] = eff_dist
                            SIGNAL_STATE_TRACKER["trip"] = False
                        elif pr_state == "warning" and pr_dist is not None:
                            SIGNAL_STATE_TRACKER["signal_state"] = "YELLOW"
                            SIGNAL_STATE_TRACKER["target_speed"] = 60.0 if pr_aspect == 1 else (30.0 if pr_aspect == 2 else 0.0)
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = max(0.0, float(pr_dist))
                            SIGNAL_STATE_TRACKER["initial_distance"] = max(0.0, float(pr_dist))
                            SIGNAL_STATE_TRACKER["trip"] = False
                        elif pr_state == "none":
                            SIGNAL_STATE_TRACKER["signal_state"] = "GREEN"
                            SIGNAL_STATE_TRACKER["target_speed"] = eff_line
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = 10000.0
                            SIGNAL_STATE_TRACKER["initial_distance"] = 10000.0
                            SIGNAL_STATE_TRACKER["trip"] = False
                        else:
                            SIGNAL_STATE_TRACKER["signal_state"] = "UNKNOWN"
                            SIGNAL_STATE_TRACKER["target_speed"] = eff_line
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = 0.0
                            SIGNAL_STATE_TRACKER["initial_distance"] = 0.0
                            SIGNAL_STATE_TRACKER["trip"] = False

                # Caso A: Canal ERTMS inyectado con datos válidos
                elif raw_sig_dist > 0.0 or raw_sig_state > 0:
                    has_native_signal_hook = True
                    with signal_lock:
                        SIGNAL_STATE_TRACKER["active"] = True
                        SIGNAL_STATE_TRACKER["source"] = "NATIVE_HOOK"

                        if raw_sig_state == 2:  # BLOCKED / Parada (Rojo)
                            SIGNAL_STATE_TRACKER["signal_state"] = "RED_APPROACH"
                            SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = max(0.0, raw_sig_dist)
                            SIGNAL_STATE_TRACKER["initial_distance"] = max(0.0, raw_sig_dist)
                            SIGNAL_STATE_TRACKER["trip"] = (raw_sig_dist <= 2.0 and phys_speed > 1.0)
                        elif raw_sig_state == 1:  # WARNING / Anuncio de parada (Amarillo)
                            SIGNAL_STATE_TRACKER["signal_state"] = "YELLOW"
                            if raw_sig_aspect == 1:
                                SIGNAL_STATE_TRACKER["target_speed"] = 60.0
                            elif raw_sig_aspect == 2:
                                SIGNAL_STATE_TRACKER["target_speed"] = 30.0
                            else:
                                SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = max(0.0, raw_sig_dist)
                            SIGNAL_STATE_TRACKER["initial_distance"] = max(0.0, raw_sig_dist)
                            SIGNAL_STATE_TRACKER["trip"] = False
                        else:  # CLEAR / Vía libre (Verde)
                            SIGNAL_STATE_TRACKER["signal_state"] = "GREEN"
                            SIGNAL_STATE_TRACKER["target_speed"] = float(current_line_speed) if current_line_speed > 0 else 300.0
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = min(raw_sig_dist, 32000.0)
                            SIGNAL_STATE_TRACKER["initial_distance"] = min(raw_sig_dist, 32000.0)
                            SIGNAL_STATE_TRACKER["trip"] = False

                # Caso B: Telemetría nativa de cabina LZB / ICE3 / S103
                elif lzb_enabled_in_cab and (raw_target_dist > 0.0 or lzb_h > 0.5):
                    has_native_signal_hook = True
                    with signal_lock:
                        SIGNAL_STATE_TRACKER["active"] = True
                        SIGNAL_STATE_TRACKER["source"] = "LOCO_LZB_NATIVE"
                        effective_dist = max(0.0, raw_target_dist)
                        SIGNAL_STATE_TRACKER["distance_to_signal"] = effective_dist
                        SIGNAL_STATE_TRACKER["initial_distance"] = max(SIGNAL_STATE_TRACKER.get("initial_distance", 0.0), effective_dist)

                        if lzb_h > 0.5 or (raw_target_dist > 0 and raw_target_spd == 0):
                            SIGNAL_STATE_TRACKER["signal_state"] = "RED_APPROACH"
                            SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                            SIGNAL_STATE_TRACKER["trip"] = (effective_dist <= 2.0 and phys_speed > 1.0)
                        elif lzb_g > 0.5 or (0 < raw_target_spd < current_line_speed):
                            SIGNAL_STATE_TRACKER["signal_state"] = "YELLOW"
                            SIGNAL_STATE_TRACKER["target_speed"] = float(raw_target_spd)
                            SIGNAL_STATE_TRACKER["trip"] = False
                        else:
                            SIGNAL_STATE_TRACKER["signal_state"] = "GREEN"
                            SIGNAL_STATE_TRACKER["target_speed"] = float(current_line_speed) if current_line_speed > 0 else 300.0
                            SIGNAL_STATE_TRACKER["trip"] = False
                elif os.path.isfile(baliza_path):
                    try:
                        with open(baliza_path, "r", encoding="utf-8", errors="ignore") as bf:
                            bdata = json.load(bf)
                        seq = int(bdata.get("seq", -1))
                        if seq != SIGNAL_STATE_TRACKER["last_seq"]:
                            consist_spd = float(bdata.get("consist_speed", 0.0))
                            # Regla 3: Filtro anti-trenes IA (tolerancia +/- 5 km/h)
                            if abs(consist_spd - phys_speed) <= 5.0:
                                sig_state = str(bdata.get("signal_state", "GREEN")).upper()
                                tgt_spd   = float(bdata.get("target_speed", -1))
                                dst       = float(bdata.get("distance_to_signal", 0))
                                src       = str(bdata.get("source", "BALIZA"))
                                client_data = str(bdata.get("client_data", "")).strip()

                                parsed_ssp = parse_client_speed_data(client_data, current_line_speed)

                                with signal_lock:
                                    SIGNAL_STATE_TRACKER["last_seq"] = seq
                                    SIGNAL_STATE_TRACKER["signal_state"] = sig_state
                                    SIGNAL_STATE_TRACKER["source"] = src
                                    SIGNAL_STATE_TRACKER["client_data"] = client_data

                                    if parsed_ssp:
                                        dup = False
                                        for b in BALISE_ANNOUNCED_SSP:
                                            if abs(b["distance"] - parsed_ssp["distance"]) < 50 and b["speed"] == parsed_ssp["speed"]:
                                                dup = True
                                                break
                                        if not dup:
                                            BALISE_ANNOUNCED_SSP.append(parsed_ssp)
                                            print(f"[BALIZA CLIENT_DATA] Anticipo proyectado: {parsed_ssp['speed']} km/h a {parsed_ssp['distance']}m ({client_data})")

                                    # Requisito 1: Horizonte de Autorización (MA) en Vía Libre (Nivel 1)
                                    if sig_state == "GREEN" or tgt_spd < 0:
                                        SIGNAL_STATE_TRACKER["active"] = True
                                        SIGNAL_STATE_TRACKER["signal_state"] = "GREEN"
                                        SIGNAL_STATE_TRACKER["target_speed"] = float(current_line_speed) if current_line_speed > 0 else 120.0
                                        SIGNAL_STATE_TRACKER["distance_to_signal"] = 3000.0
                                        SIGNAL_STATE_TRACKER["initial_distance"] = 3000.0
                                        SIGNAL_STATE_TRACKER["trip"] = False
                                    elif sig_state == "RED_PASSED":
                                        SIGNAL_STATE_TRACKER["active"] = True
                                        SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                                        SIGNAL_STATE_TRACKER["distance_to_signal"] = 0.0
                                        SIGNAL_STATE_TRACKER["initial_distance"] = 0.0
                                        SIGNAL_STATE_TRACKER["trip"] = True
                                    elif sig_state == "RED_APPROACH":
                                        SIGNAL_STATE_TRACKER["active"] = True
                                        SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                                        SIGNAL_STATE_TRACKER["distance_to_signal"] = 300.0
                                        SIGNAL_STATE_TRACKER["initial_distance"] = 300.0
                                        SIGNAL_STATE_TRACKER["trip"] = False
                                    elif sig_state == "YELLOW":
                                        SIGNAL_STATE_TRACKER["active"] = True
                                        SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                                        SIGNAL_STATE_TRACKER["distance_to_signal"] = 1500.0
                                        SIGNAL_STATE_TRACKER["initial_distance"] = 1500.0
                                        SIGNAL_STATE_TRACKER["trip"] = False
                                    elif sig_state == "CAUTION":
                                        SIGNAL_STATE_TRACKER["active"] = True
                                        SIGNAL_STATE_TRACKER["target_speed"] = tgt_spd if tgt_spd > 0 else 120.0
                                        SIGNAL_STATE_TRACKER["distance_to_signal"] = 1500.0
                                        SIGNAL_STATE_TRACKER["initial_distance"] = 1500.0
                                        SIGNAL_STATE_TRACKER["trip"] = False
                                    else:
                                        SIGNAL_STATE_TRACKER["active"] = True
                                        SIGNAL_STATE_TRACKER["target_speed"] = tgt_spd
                                        SIGNAL_STATE_TRACKER["distance_to_signal"] = dst
                                        SIGNAL_STATE_TRACKER["initial_distance"] = dst
                                        SIGNAL_STATE_TRACKER["trip"] = False
                            else:
                                with signal_lock:
                                    SIGNAL_STATE_TRACKER["last_seq"] = seq
                    except Exception:
                        pass

                # -------------------------------------------------------------
                # Regla 4: Descuento continuo de metros (Odómetro)
                # -------------------------------------------------------------
                with signal_lock:
                    dt = 0.0
                    if SIGNAL_STATE_TRACKER["last_sim_time"] is not None:
                        d_sim = current_sim_time - SIGNAL_STATE_TRACKER["last_sim_time"]
                        if 0.0 < d_sim < 2.0:
                            dt = d_sim
                        elif SIGNAL_STATE_TRACKER["last_wall_time"] is not None:
                            d_wall = now_wall - SIGNAL_STATE_TRACKER["last_wall_time"]
                            if 0.0 < d_wall < 0.5:
                                dt = d_wall

                    SIGNAL_STATE_TRACKER["last_sim_time"] = current_sim_time
                    SIGNAL_STATE_TRACKER["last_wall_time"] = now_wall

                    if dt > 0.0 and phys_speed > 0.0:
                        ds = (phys_speed / 3.6) * dt
                        if not has_native_signal_hook and SIGNAL_STATE_TRACKER["active"] and not SIGNAL_STATE_TRACKER["trip"]:
                            SIGNAL_STATE_TRACKER["distance_to_signal"] = max(0.0, SIGNAL_STATE_TRACKER["distance_to_signal"] - ds)
                        # Descontar distancia de los anuncios de baliza
                        for b_item in BALISE_ANNOUNCED_SSP:
                            b_item["distance"] = max(0.0, b_item["distance"] - ds)
                        BALISE_ANNOUNCED_SSP[:] = [b for b in BALISE_ANNOUNCED_SSP if b["distance"] > 5.0]

                    sig_act = SIGNAL_STATE_TRACKER["active"]
                    sig_st  = SIGNAL_STATE_TRACKER["signal_state"]
                    sig_tsp = SIGNAL_STATE_TRACKER["target_speed"]
                    sig_dst = round(SIGNAL_STATE_TRACKER["distance_to_signal"], 1)
                    sig_trp = SIGNAL_STATE_TRACKER["trip"]
                    sig_src = SIGNAL_STATE_TRACKER["source"]

                # -------------------------------------------------------------
                # Requisito 3: Proyección en tiempo real de escalones SSP en la MA
                # -------------------------------------------------------------
                ssp_ahead = get_ssp_ahead(curr_lat, curr_lon, SSP_STATE["heading_x"], SSP_STATE["heading_y"], 32000.0)
                with signal_lock:
                    SIGNAL_STATE_TRACKER["ssp_ahead"] = ssp_ahead

                # Variables LZB nativas y dígitos de cabina S103
                lzb_act_raw = float(channels.get("LZBActive", 0.0))
                has_dist_digits = "TargetDistanceDigits1000" in channels and float(channels["TargetDistanceDigits1000"]) >= 0
                if has_dist_digits:
                    s103_dist = float(channels["TargetDistanceDigits1000"]) * 1000.0 + max(0.0, float(channels.get("TargetDistanceDigits100", 0.0))) * 100.0
                else:
                    s103_dist = 0.0

                has_target_spd_digits = "TargetSpeed100" in channels and float(channels["TargetSpeed100"]) >= 0
                if has_target_spd_digits:
                    s103_target_spd = float(channels["TargetSpeed100"]) * 100.0 + max(0.0, float(channels.get("TargetSpeed10", 0.0))) * 10.0 + max(0.0, float(channels.get("TargetSpeed1", 0.0)))
                else:
                    s103_target_spd = 0.0

                lzb_led_val = float(channels.get("LZBLED", 0.0))
                if "LZBOnOff" in channels and 0.0 < lzb_led_val <= 350.0:
                    lzb_led_val = lzb_led_val * 100.0
                if lzb_led_val <= 0.0 and s103_dist > 0.0:
                    lzb_led_val = s103_dist

                lzb_vziel = float(channels.get("LZB_VZiel", 0.0))
                if lzb_vziel <= 0.0 and s103_target_spd > 0.0:
                    lzb_vziel = s103_target_spd

                lzb_act_val = float(channels.get("LZBActive", 0.0))
                has_lzb_channel = ("LZBActive" in channels or "LZBEnable" in channels)
                has_lzb_switch = ("LZBOnOff" in channels)
                lzb_switch_on = float(channels.get("LZBOnOff", 0.0)) > 0.5
                lzb_vsoll = float(round(channels.get("VSoll", 300.0))) if "VSoll" in channels else 300.0
                lzb_lm_u = float(channels.get("LZB_LM_U", 0.0))
                sg_lzb = float(channels.get("SG_Lzb_State", 0.0))
                if (has_lzb_channel and lzb_act_val < 0.5) or (has_lzb_switch and not lzb_switch_on):
                    lzb_active = False
                    lzb_led_val = 0.0
                    lzb_vziel = 0.0
                else:
                    lzb_active = bool(lzb_act_val > 0.5 or lzb_led_val > 0.0 or lzb_lm_u > 0.5 or sg_lzb >= 2.0)

                try:
                    asfa_telemetry = extract_asfa_telemetry(channels, route_frame)
                except Exception:
                    asfa_telemetry = {"source": "none", "active": False}
                try:
                    route_context = route_sync_mgr.update_and_get(
                        curr_lat,
                        curr_lon,
                        loco=loco,
                        sim_seconds=current_sim_time,
                        heading_x=SSP_STATE["heading_x"],
                        heading_y=SSP_STATE["heading_y"],
                        speed_kmh=phys_speed,
                    )
                except Exception:
                    route_context = None
                if asfa_telemetry.get("source") in ("none", "baliza"):
                    panel_453 = asfa_453.update(loco, channels, route_frame, route_context, virtual, phys_speed)
                    if panel_453 is not None:
                        asfa_telemetry = panel_453
                        # Aplicar freno de emergencia real en RailWorks ante intervencion ASFA
                        prev_453_trip = getattr(asfa_453, "_last_applied_trip", False)
                        curr_453_trip = bool(panel_453.get("intervencion"))
                        if curr_453_trip != prev_453_trip:
                            asfa_453._last_applied_trip = curr_453_trip
                            with cmd_lock:
                                PENDING_EBI_COMMAND["active"] = curr_453_trip
                virtual.update({
                    "playerRoute": route_frame,
                    "routeContext": route_context,
                    "asfa": asfa_telemetry,
                    "baliza": route_frame.get("baliza") if isinstance(route_frame, dict) else None,
                    "lat": virtual.get("lat", virtual.get("latitude", 0.0)),
                    "lon": virtual.get("lon", virtual.get("longitude", 0.0)),
                    "latitude": virtual.get("lat", virtual.get("latitude", 0.0)),
                    "longitude": virtual.get("lon", virtual.get("longitude", 0.0)),
                    "gradient": virtual.get("gradient", 0.0),
                    "simTime": virtual.get("simTime", virtual.get("time_s", 0.0)),
                    "time_s": virtual.get("simTime", virtual.get("time_s", 0.0)),
                    "speedKmh": phys_speed,
                    "lzbActive": lzb_active,
                    "LZBLED": lzb_led_val,
                    "LZB_VZiel": lzb_vziel,
                    "VSoll": lzb_vsoll,
                    "atfSpeed": lzb_vsoll,
                    "atf_speed": lzb_vsoll,
                    "signalActive": sig_act,
                    "signalState": sig_st,
                    "signalTargetSpeed": sig_tsp,
                    "signalDistance": sig_dst,
                    "maDistance": sig_dst,
                    "signalTrip": sig_trp,
                    "signalSource": sig_src,
                })

                floats   = automap_floats(names, channels)
                all_f    = [channels[n] for n in names]
                with dll_lock:
                    dll_state.update(connected=True, loco=loco, channels=channels,
                                     virtual=virtual, floats=floats, all_floats=all_f)
            elif not rw_alive or (now - last_connected_at) > 0.8:
                asfa_453.disconnect()
                with signal_lock:
                    route_reader = RouteReader()
                    SIGNAL_STATE_TRACKER["last_sim_time"] = None
                    SIGNAL_STATE_TRACKER["last_wall_time"] = None
                with dll_lock:
                    dll_state.update(connected=False, loco="", channels={},
                                     virtual={}, floats=[0.0]*500, all_floats=[])
        except Exception as exc:
            if time.time() - last_err_ts >= 5.0:
                last_err_ts = time.time()
                try:
                    os.makedirs(os.path.dirname(err_log_path), exist_ok=True)
                    with open(err_log_path, "a", encoding="utf-8") as ef:
                        ef.write(f"[{time.strftime('%H:%M:%S')}] reader_loop error: {exc}\n")
                except Exception:
                    pass
            if not rw_alive or (time.time() - last_connected_at) > 1.5:
                asfa_453.disconnect()
                route_reader = RouteReader()
                with dll_lock:
                    dll_state.update(connected=False, loco="", channels={},
                                     virtual={}, floats=[0.0]*500, all_floats=[])
        elapsed = time.perf_counter() - t_start
        sleep_time = max(0.005, interval - elapsed)
        time.sleep(sleep_time)

class RegionSelector:
    def __init__(self, prompt_text=""):
        self.result = None
        self.prompt_text = prompt_text

    def select(self):
        import tkinter as tk
        root = tk.Tk()
        root.attributes("-fullscreen", True)
        root.attributes("-alpha", 0.35)
        root.attributes("-topmost", True)
        root.config(cursor="crosshair", bg="black")
        canvas = tk.Canvas(root, bg="black", highlightthickness=0)
        canvas.pack(fill=tk.BOTH, expand=True)
        sw = root.winfo_screenwidth()
        txt = self.prompt_text if self.prompt_text else (
            "Dibuja un rectangulo sobre el HUD F3\n[ESC para cancelar]"
        )
        canvas.create_text(sw//2, 60, justify="center", fill="#00FFB3",
            font=("Segoe UI", 16, "bold"), text=txt)
        x0=y0=x1=y1=0
        drawing=[False]
        rid=[None]
        def press(e):
            nonlocal x0,y0; x0,y0=e.x,e.y; drawing[0]=True
            if rid[0]: canvas.delete(rid[0])
        def drag(e):
            if not drawing[0]: return
            if rid[0]: canvas.delete(rid[0])
            rid[0]=canvas.create_rectangle(x0,y0,e.x,e.y,outline="#00FFB3",width=3,fill="#002211")
        def release(e):
            nonlocal x1,y1; x1,y1=e.x,e.y; drawing[0]=False; root.destroy()
        def esc(e):
            nonlocal x0,y0,x1,y1; x0=y0=x1=y1=0; root.destroy()
        canvas.bind("<ButtonPress-1>",   press)
        canvas.bind("<B1-Motion>",       drag)
        canvas.bind("<ButtonRelease-1>", release)
        root.bind("<Escape>", esc)
        root.mainloop()
        x=min(x0,x1); y=min(y0,y1); w=abs(x1-x0); h=abs(y1-y0)
        if w>10 and h>10:
            self.result={
                "left":  int(x * DPI_SCALE),
                "top":   int(y * DPI_SCALE),
                "width": int(w * DPI_SCALE),
                "height":int(h * DPI_SCALE),
            }
        return self.result

def configure_ocr_regions():
    print("[OCR] Abriendo selector para SEMÁFORO y DISTANCIA...")
    p1 = RegionSelector(
        "PASO 1 DE 2: Dibuja un rectángulo sobre el SEMÁFORO y la DISTANCIA en el HUD F3\n"
        "(El icono del semáforo con luz verde/amarilla/roja y los dígitos de distancia, ej. '2.7km') | ESC para saltar"
    ).select()

    print("[OCR] Abriendo selector para CÍRCULO DE VELOCIDAD LÍMITE...")
    p2 = RegionSelector(
        "PASO 2 DE 2: Dibuja un rectángulo sobre el CÍRCULO DE VELOCIDAD en el HUD F3\n"
        "(Donde marca la velocidad actual y la velocidad máxima permitida, ej. 300) | ESC para saltar"
    ).select()

    cfg = {}
    if p1:
        cfg["ocr_region_signal"] = p1
        with ocr_lock:
            ocr_state["region_signal"] = p1
            ocr_state["connected"] = True
    if p2:
        cfg["ocr_region_speed"] = p2
        with ocr_lock:
            ocr_state["region_speed"] = p2
            ocr_state["connected"] = True
    if p1 and not p2:
        cfg["ocr_region_trainb"] = p1
        with ocr_lock:
            ocr_state["region"] = p1
    elif p2 and not p1:
        cfg["ocr_region_trainb"] = p2
        with ocr_lock:
            ocr_state["region"] = p2
    elif p1 and p2:
        cfg["ocr_region_trainb"] = p1
        with ocr_lock:
            ocr_state["region"] = p1

    if cfg:
        save_config(cfg)
        print(f"[OCR] Guardada configuración calibrada: {list(cfg.keys())}")

def configure_ocr_region():
    configure_ocr_regions()

def load_ocr_region():
    if not (MSS_OK and CV2_OK and NP_OK and PIL_OK):
        return False
    cfg = load_config()
    reg_sig = cfg.get("ocr_region_signal") or cfg.get("ocr_region_trainb")
    reg_spd = cfg.get("ocr_region_speed")

    with ocr_lock:
        if reg_sig:
            ocr_state["region_signal"] = reg_sig
            ocr_state["region"] = reg_sig
            ocr_state["connected"] = True
        if reg_spd:
            ocr_state["region_speed"] = reg_spd
            ocr_state["connected"] = True
    return bool(reg_sig or reg_spd)

def read_ocr_text(img_pil):
    if img_pil is None:
        return ""
    # 1. Intentar Winsdk (Windows Media OCR nativo de Windows 10/11)
    try:
        import io, asyncio
        from winsdk.windows.media.ocr import OcrEngine
        from winsdk.windows.graphics.imaging import BitmapDecoder
        from winsdk.windows.storage.streams import InMemoryRandomAccessStream, DataWriter

        async def _run_win_ocr():
            buf = io.BytesIO()
            if img_pil.width < 150 or img_pil.height < 60:
                resized = img_pil.resize((img_pil.width * 2, img_pil.height * 2), Image.Resampling.BILINEAR)
                resized.save(buf, format="PNG")
            else:
                img_pil.save(buf, format="PNG")
            
            stream = InMemoryRandomAccessStream()
            writer = DataWriter(stream)
            writer.write_bytes(buf.getvalue())
            await writer.store_async()
            await writer.flush_async()
            stream.seek(0)

            decoder = await BitmapDecoder.create_async(stream)
            bitmap = await decoder.get_software_bitmap_async()
            engine = OcrEngine.try_create_from_user_profile_languages()
            res = await engine.recognize_async(bitmap)
            return " ".join([l.text for l in res.lines])

        loop = asyncio.new_event_loop()
        res_txt = loop.run_until_complete(_run_win_ocr())
        loop.close()
        if res_txt and res_txt.strip():
            return res_txt.strip()
    except Exception:
        pass

    # 2. Intentar ddddocr (ONNX Runtime de alto rendimiento)
    if _dddd_ocr:
        try:
            import io
            buf = io.BytesIO()
            img_pil.save(buf, format="PNG")
            raw_d = _dddd_ocr.classification(buf.getvalue())
            if raw_d and raw_d.strip():
                return raw_d.strip()
        except Exception:
            pass

    # 3. Fallback Pytesseract si está disponible
    if TESS_OK:
        try:
            cfg = "--psm 6 --oem 3"
            res_tess = pytesseract.image_to_string(img_pil, config=cfg)
            if res_tess and res_tess.strip():
                return res_tess.strip()
        except Exception:
            pass

    return ""

def extract_speed_from_image(img_cv):
    if img_cv is None or img_cv.size == 0:
        return None, ""
    h, w = img_cv.shape[:2]
    slices = []
    # En el HUD F4 de Train Simulator, el dial circular contiene la velocidad actual arriba
    # (ej 35.0 o 0.0), el límite de vía en el centro-bajo (ej 30, 70, 120, 300) y Amperios al fondo.
    if h >= 25:
        # Franja ajustada al número de límite (aislando la velocidad superior y amperios inferior)
        slices.append(img_cv[int(h*0.45):int(h*0.72), int(w*0.18):int(w*0.82)])
        slices.append(img_cv[int(h*0.42):int(h*0.78), int(w*0.15):int(w*0.85)])
        slices.append(img_cv[int(h*0.38):int(h*0.84), int(w*0.12):int(w*0.88)])
    slices.append(img_cv)

    valid_speeds = {350, 320, 300, 280, 270, 250, 230, 220, 200, 190, 180, 170, 160, 150, 140, 130, 120, 110, 100, 90, 80, 70, 60, 50, 40, 30, 20}
    last_raw = ""
    for target in slices:
        if target.size == 0:
            continue
        # Reescalado x3 y preprocesado para texto gris claro sobre fondo gris oscuro
        up = cv2.resize(target, (0, 0), fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        gray = cv2.cvtColor(up, cv2.COLOR_BGR2GRAY)
        norm = cv2.normalize(gray, None, 0, 255, cv2.NORM_MINMAX)

        # 1. Probar con Windows Media OCR nativo
        try:
            pil_up = Image.fromarray(cv2.cvtColor(up, cv2.COLOR_BGR2RGB))
            txt_win = read_ocr_text(pil_up)
            if txt_win:
                last_raw = txt_win
                spd = parse_speed(txt_win)
                if spd is not None and spd in valid_speeds:
                    return float(spd), txt_win
        except Exception:
            pass

        # 2. Probar con ddddocr
        if _dddd_ocr:
            for th_val in [130, 110, 150]:
                _, th = cv2.threshold(norm, th_val, 255, cv2.THRESH_BINARY)
                raw = _dddd_ocr.classification(cv2.imencode('.png', th)[1].tobytes())
                if raw:
                    last_raw = raw
                    cleaned = raw.lower().replace('o', '0').replace('b', '0').replace('l', '1').replace('i', '1')
                    nums = re.findall(r'\d{2,3}', cleaned)
                    for n in nums:
                        val = int(n)
                        if val in valid_speeds:
                            return float(val), raw

            _, otsu = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
            for im in [otsu, up]:
                raw = _dddd_ocr.classification(cv2.imencode('.png', im)[1].tobytes())
                if raw:
                    last_raw = raw
                    cleaned = raw.lower().replace('o', '0').replace('b', '0').replace('l', '1').replace('i', '1')
                    nums = re.findall(r'\d{2,3}', cleaned)
                    for n in nums:
                        val = int(n)
                        if val in valid_speeds:
                            return float(val), raw

    return None, last_raw

def detect_signal_aspect(img_cv):
    if img_cv is None or img_cv.size == 0:
        return "NONE"
    try:
        hsv = cv2.cvtColor(img_cv, cv2.COLOR_BGR2HSV)
        # Verde intenso
        mask_g = cv2.inRange(hsv, np.array([35, 70, 70]), np.array([85, 255, 255]))
        g_cnt = cv2.countNonZero(mask_g)

        # Amarillo / Ámbar
        mask_y = cv2.inRange(hsv, np.array([15, 90, 90]), np.array([34, 255, 255]))
        y_cnt = cv2.countNonZero(mask_y)

        # Rojo
        mask_r1 = cv2.inRange(hsv, np.array([0, 90, 90]), np.array([10, 255, 255]))
        mask_r2 = cv2.inRange(hsv, np.array([170, 90, 90]), np.array([180, 255, 255]))
        mask_r = cv2.bitwise_or(mask_r1, mask_r2)
        r_cnt = cv2.countNonZero(mask_r)

        min_pixels = 8
        if r_cnt >= min_pixels and r_cnt > g_cnt and r_cnt > y_cnt:
            return "RED"
        elif y_cnt >= min_pixels and y_cnt > g_cnt:
            return "YELLOW"
        elif g_cnt >= min_pixels:
            return "GREEN"
    except Exception:
        pass
    return "NONE"

def parse_distance(text):
    if not text:
        return None
    text = text.replace(",", ".").strip()
    m = re.search(r'(\d+(?:\.\d+)?)\s*(km|k|m)?', text, re.IGNORECASE)
    if not m:
        return None
    val = float(m.group(1))
    unit = (m.group(2) or '').lower()

    if unit in ['km', 'k']:
        if val > 15.0 and val <= 99.0:
            val = val / 10.0
        return val * 1000.0
    elif unit == 'm':
        return val
    else:
        if val <= 15.0:
            return val * 1000.0
        elif val >= 100.0:
            return val
        elif 15.0 < val < 100.0:
            return (val / 10.0) * 1000.0
    return None

def parse_speed(text):
    if not text:
        return None
    m = re.findall(r'\b\d{2,3}\b', text)
    valid_speeds = [350, 320, 300, 270, 250, 230, 220, 200, 170, 160, 140, 130, 120, 100, 90, 80, 70, 60, 50, 40, 30]
    for s in m:
        val = int(s)
        if val in valid_speeds:
            return float(val)
        if val % 10 == 0 and 30 <= val <= 350:
            return float(val)
    return None

def ocr_loop():
    if not (MSS_OK and CV2_OK and NP_OK and PIL_OK):
        print("[OCR] Dependencias OCR no presentes, loop OCR desactivado")
        return
    OCR_INTERVAL = 0.35  # ~2.8 Hz: tasa óptima para HUD que reduce el uso de CPU a < 1%
    sct = mss.mss()

    while True:
        t_start = time.perf_counter()

        # Si el tren ya dispone de telemetría nativa activa (S-103 / BR407 / LZB), pausar OCR para ahorrar 100% de CPU
        with signal_lock:
            has_native = (
                SIGNAL_STATE_TRACKER.get("source") in ("LOCO_LZB_NATIVE", "NATIVE_HOOK", "PLAYER_ROUTE") and
                SIGNAL_STATE_TRACKER.get("active", False)
            )
        with dll_lock:
            route_frame = dll_state["virtual"].get("playerRoute")
        if has_native or (route_frame and route_frame["status"] == "live" and route_frame["speedLimit"] is not None):
            time.sleep(1.0)
            continue

        with ocr_lock:
            reg_sig = ocr_state.get("region_signal") or ocr_state.get("region")
            reg_spd = ocr_state.get("region_speed") or ocr_state.get("region")
            user_enabled = ocr_state.get("user_enabled", True)

        now_wall = time.perf_counter()

        if user_enabled and (reg_sig or reg_spd):
            try:
                # 1. Proceso de Semáforo y Distancia (HUD F3)
                if reg_sig:
                    sig_shot = sct.grab(reg_sig)
                    sig_raw = Image.frombytes("RGB", sig_shot.size, sig_shot.bgra, "raw", "BGRX")
                    sig_cv = cv2.cvtColor(np.array(sig_raw), cv2.COLOR_RGB2BGR)

                    aspect = detect_signal_aspect(sig_cv)
                    text_sig = read_ocr_text(sig_raw)
                    dist = parse_distance(text_sig)

                    with signal_lock:
                        if dist is not None:
                            last_ocr = SIGNAL_STATE_TRACKER.get("last_ocr_dist")
                            SIGNAL_STATE_TRACKER["hud_detected"] = True
                            SIGNAL_STATE_TRACKER["last_hud_seen_time"] = now_wall
                            SIGNAL_STATE_TRACKER["source"] = "HUD_F3"

                            # Sincronizar en el cambio exacto de dígito o nuevo cantón
                            if last_ocr is None or abs(dist - last_ocr) >= 40.0:
                                SIGNAL_STATE_TRACKER["last_ocr_dist"] = dist
                                SIGNAL_STATE_TRACKER["distance_to_signal"] = dist
                                SIGNAL_STATE_TRACKER["initial_distance"] = dist

                        if aspect in ["GREEN", "YELLOW", "RED"]:
                            SIGNAL_STATE_TRACKER["signal_state"] = aspect
                            SIGNAL_STATE_TRACKER["active"] = True
                            if aspect == "GREEN":
                                with ocr_lock:
                                    line_spd = float(ocr_state.get("permitted_speed", 300.0))
                                SIGNAL_STATE_TRACKER["target_speed"] = line_spd if line_spd > 0 else 300.0
                                SIGNAL_STATE_TRACKER["trip"] = False
                                # Si ya rebasó la señal en verde (distancia llegó a 0)
                                if SIGNAL_STATE_TRACKER["distance_to_signal"] <= 0:
                                    SIGNAL_STATE_TRACKER["distance_to_signal"] = 3000.0
                                    SIGNAL_STATE_TRACKER["initial_distance"] = 3000.0
                            elif aspect == "YELLOW":
                                with ocr_lock:
                                    line_spd = float(ocr_state.get("permitted_speed", 0.0))
                                # En LAV, el aspecto amarillo suele acompañarse de indicación alfanumérica (ej. 120 km/h)
                                SIGNAL_STATE_TRACKER["target_speed"] = line_spd if line_spd > 0 else 120.0
                                SIGNAL_STATE_TRACKER["trip"] = False
                            elif aspect == "RED":
                                SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                                SIGNAL_STATE_TRACKER["trip"] = False

                    # Si el semáforo también contiene la velocidad en el mismo encuadre
                    if ocr_state.get("permitted_speed", 0.0) <= 0:
                        spd_fb, raw_fb = extract_speed_from_image(sig_cv)
                        if spd_fb is not None and spd_fb > 0:
                            with ocr_lock:
                                ocr_state["permitted_speed"] = spd_fb
                                if raw_fb:
                                    ocr_state["raw_text"] = raw_fb

                # 2. Proceso de Velocidad Máxima de Vía (HUD F4 / F3)
                if reg_spd:
                    spd_shot = sct.grab(reg_spd)
                    spd_raw = Image.frombytes("RGB", spd_shot.size, spd_shot.bgra, "raw", "BGRX")
                    spd_cv = cv2.cvtColor(np.array(spd_raw), cv2.COLOR_RGB2BGR)
                    spd, raw_spd = extract_speed_from_image(spd_cv)
                    with ocr_lock:
                        if raw_spd:
                            ocr_state["raw_text"] = raw_spd
                        if spd is not None and spd > 0:
                            ocr_state["permitted_speed"] = spd

            except Exception:
                pass

        # Si el HUD deja de aportar datos, invalida solo esa observación.
        # No se debe inventar una señal verde ni una distancia nueva.
        with signal_lock:
            last_seen = SIGNAL_STATE_TRACKER.get("last_hud_seen_time", 0.0)
            if SIGNAL_STATE_TRACKER.get("source") == "HUD_F3" and (now_wall - last_seen) > 3.0:
                SIGNAL_STATE_TRACKER["hud_detected"] = False
                SIGNAL_STATE_TRACKER["active"] = False
                SIGNAL_STATE_TRACKER["signal_state"] = "UNKNOWN"
                SIGNAL_STATE_TRACKER["target_speed"] = 0.0
                SIGNAL_STATE_TRACKER["distance_to_signal"] = 0.0
                SIGNAL_STATE_TRACKER["initial_distance"] = 0.0
                SIGNAL_STATE_TRACKER["trip"] = False
                SIGNAL_STATE_TRACKER["source"] = "STALE"

        elapsed = time.perf_counter() - t_start
        sleep_time = max(0.1, OCR_INTERVAL - elapsed)
        time.sleep(sleep_time)

def _find_railworks_hwnd():
    """Locate the main visible window of Train Simulator Classic."""
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    result = []

    EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)

    def _cb(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if not pid.value:
            return True
        h_proc = kernel32.OpenProcess(0x1000, False, pid.value)  # PROCESS_QUERY_LIMITED_INFORMATION
        if h_proc:
            try:
                buf = ctypes.create_unicode_buffer(512)
                sz = wintypes.DWORD(512)
                if kernel32.QueryFullProcessImageNameW(h_proc, 0, buf, ctypes.byref(sz)):
                    exe_name = os.path.basename(buf.value).lower()
                    if exe_name in ("railworks64.exe", "railworksdx12_64.exe", "railworks.exe"):
                        result.append(hwnd)
                        return False
            finally:
                kernel32.CloseHandle(h_proc)
        return True

    user32.EnumWindows(EnumWindowsProc(_cb), 0)
    return result[0] if result else None


def _capture_rect_win_ocr(left: int, top: int, width: int, height: int) -> str:
    """Capture a screen rectangle with GDI32 (no PIL) and run Windows built-in OCR via PowerShell."""
    if width <= 20 or height <= 20:
        return ""
    ps_script = f"""
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$bmp = New-Object System.Drawing.Bitmap {width}, {height}
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen({left}, {top}, 0, 0, $bmp.Size)
$g.Dispose()
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
$ms.Position = 0
$ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.IsGenericMethod }})[0]
function Await($op, $type) {{
  $m = $asTaskGeneric.MakeGenericMethod($type)
  $t = $m.Invoke($null, @($op))
  $t.Wait()
  return $t.Result
}}
$dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
$sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($eng) {{
  $res = Await ($eng.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
  Write-Output $res.Text
}}
"""
    try:
        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_script],
            capture_output=True,
            text=True,
            timeout=2.2,
            startupinfo=si,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if proc.returncode == 0:
            return (proc.stdout or "").lower()
    except Exception:
        pass
    return ""


def _read_railworks_tab_outcome(hwnd: int, pre_sig_state: str | None) -> str:
    """Detect pass-at-danger response from RailWorks signal state or Windows OCR."""
    try:
        with dll_lock:
            pr = (dll_state.get("virtual") or {}).get("playerRoute") or {}
            post_sig = ((pr.get("signal") or {}).get("state")) if isinstance(pr, dict) else None
        if pre_sig_state == "stop" and post_sig in ("warning", "none"):
            return "granted"
    except Exception:
        pass
    try:
        rect = wintypes.RECT()
        if ctypes.windll.user32.GetWindowRect(hwnd, ctypes.byref(rect)):
            w = rect.right - rect.left
            h = rect.bottom - rect.top
            if w > 300 and h > 200:
                left = rect.left + int(w * 0.22)
                top = rect.top + int(h * 0.15)
                width = int(w * 0.56)
                height = int(h * 0.55)
                txt = ""
                if OCR_AVAILABLE and pytesseract is not None:
                    try:
                        from PIL import ImageGrab
                        img = ImageGrab.grab(bbox=(left, top, left + width, top + height))
                        txt = (pytesseract.image_to_string(img) or "").lower()
                    except Exception:
                        txt = ""
                if not txt:
                    txt = _capture_rect_win_ocr(left, top, width, height)
                if any(k in txt for k in ("concedid", "autorizad", "aprobad", "permiso conced", "granted", "approved", "allowed")):
                    return "granted"
                if any(k in txt for k in ("denegad", "rechazad", "denied", "refused")):
                    return "denied"
    except Exception:
        pass
    return "sent"


def send_railworks_tab(reverse: bool = False) -> tuple[bool, str, str]:
    """Send TAB to RailWorks, read in-game response via Windows OCR, dismiss popup, and restore focus."""
    hwnd = _find_railworks_hwnd()
    if not hwnd:
        return False, "No se encontró la ventana de Train Simulator Classic abierta", "error"

    try:
        with dll_lock:
            pr = (dll_state.get("virtual") or {}).get("playerRoute") or {}
            pre_sig = ((pr.get("signal") or {}).get("state")) if isinstance(pr, dict) else None
    except Exception:
        pre_sig = None

    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [
            ("wVk", wintypes.WORD),
            ("wScan", wintypes.WORD),
            ("dwFlags", wintypes.DWORD),
            ("time", wintypes.DWORD),
            ("dwExtraInfo", ctypes.c_size_t),
        ]

    class _INPUT_UNION(ctypes.Union):
        _fields_ = [("ki", KEYBDINPUT), ("pad", ctypes.c_ubyte * 28)]

    class INPUT(ctypes.Structure):
        _fields_ = [("type", wintypes.DWORD), ("u", _INPUT_UNION)]

    INPUT_KEYBOARD = 1
    KEYEVENTF_KEYUP = 0x0002
    VK_TAB = 0x09
    VK_RETURN = 0x0D
    VK_LSHIFT = 0xA0

    fg = user32.GetForegroundWindow()
    fg_tid = user32.GetWindowThreadProcessId(fg, None) if fg else 0
    cur_tid = kernel32.GetCurrentThreadId()

    def _focus_window(target_hwnd: int) -> None:
        t_tid = user32.GetWindowThreadProcessId(target_hwnd, None) if target_hwnd else 0
        a_fg = bool(fg_tid and fg_tid != cur_tid and user32.AttachThreadInput(cur_tid, fg_tid, True))
        a_tg = bool(t_tid and t_tid != cur_tid and t_tid != fg_tid and user32.AttachThreadInput(cur_tid, t_tid, True))
        try:
            if user32.IsIconic(target_hwnd):
                user32.ShowWindow(target_hwnd, 9)  # SW_RESTORE
            user32.SetForegroundWindow(target_hwnd)
            user32.SetActiveWindow(target_hwnd)
        finally:
            if a_tg:
                user32.AttachThreadInput(cur_tid, t_tid, False)
            if a_fg:
                user32.AttachThreadInput(cur_tid, fg_tid, False)

    _focus_window(hwnd)
    time.sleep(0.05)

    def _send_key(vk: int, scan: int, up: bool = False) -> None:
        flags = KEYEVENTF_KEYUP if up else 0
        inp = INPUT(
            type=INPUT_KEYBOARD,
            u=_INPUT_UNION(ki=KEYBDINPUT(wVk=vk, wScan=scan, dwFlags=flags, time=0, dwExtraInfo=0)),
        )
        user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))

    if reverse:
        _send_key(VK_LSHIFT, 0x2A, False)
        time.sleep(0.02)
    _send_key(VK_TAB, 0x0F, False)
    time.sleep(0.07)
    _send_key(VK_TAB, 0x0F, True)
    if reverse:
        time.sleep(0.02)
        _send_key(VK_LSHIFT, 0x2A, True)

    # Esperar a que RailWorks dibuje su aviso (~0.45 s), leerlo por OCR y cerrarlo con Enter
    time.sleep(0.45)
    outcome = _read_railworks_tab_outcome(hwnd, pre_sig)
    _send_key(VK_RETURN, 0x1C, False)
    time.sleep(0.06)
    _send_key(VK_RETURN, 0x1C, True)

    if fg and fg != hwnd and user32.IsWindow(fg):
        time.sleep(0.04)
        _focus_window(fg)

    if outcome == "granted":
        return True, "REBASE AUTORIZADO", "granted"
    if outcome == "denied":
        return True, "REBASE DENEGADO POR CTC", "denied"
    return True, "SOLICITUD DE REBASE ENVIADA AL CTC", "sent"


class BridgeHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self,fmt,*a): pass

    def _empty(self, status):
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Content-Length", "0")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "X-Requested-With, Content-type")
        self.end_headers()

    def do_POST(self):
        if self.path == "/control/route":
            try:
                length = int(self.headers.get("Content-Length", 0))
                if not 0 < length <= 256:
                    raise ValueError()
                rid = json.loads(self.rfile.read(length))["id"]
                if not isinstance(rid, str) or not re.fullmatch(r"[a-fA-F0-9-]{36}", rid):
                    raise ValueError()
            except (ValueError, KeyError, TypeError):
                self._empty(400)
                return
            if route_sync_mgr is None:
                self._empty(503)
                return
            route_sync_mgr.preferred_route_id = rid.lower()
            self._json({"status": "ok"})
        elif self.path in ("/control/emergency", "/control/sbi"):
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(body.decode("utf-8"))
            except Exception:
                payload = {}
            active = bool(payload.get("active", True))
            with cmd_lock:
                if self.path == "/control/emergency":
                    PENDING_EBI_COMMAND["active"] = active
                else:
                    PENDING_SBI_COMMAND["active"] = active
            key = "emergency_brake" if self.path == "/control/emergency" else "sbi_active"
            self._json({"status": "ok", key: active})
        elif self.path == "/control/asfa":
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(body.decode("utf-8"))
            except Exception:
                payload = {}
            action = str(payload.get("action", "")).strip().lower()
            if action == "ack_event":
                if asfa_453.acknowledge(payload.get("eventId"), payload.get("key")):
                    self._json({"status": "ok"})
                else:
                    self._empty(409)
                return
            value = float(payload.get("value", 1.0))
            if action not in ASFA_CONTROL_ALIASES:
                self._empty(400)
                return
            with cmd_lock:
                PENDING_ASFA_COMMAND["action"] = action
                PENDING_ASFA_COMMAND["value"] = value
            self._json({"status": "ok", "action": action, "value": value})
        elif self.path == "/control/radio":
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length) if length > 0 else b"{}"
            try:
                payload = json.loads(body.decode("utf-8"))
            except Exception:
                payload = {}
            reverse = bool(payload.get("reverse", False))
            ok, msg, outcome = send_railworks_tab(reverse=reverse)
            self._json({"status": "ok" if ok else "error", "ok": ok, "message": msg, "outcome": outcome, "reverse": reverse})
        else:
            self._empty(404)

    def _json(self, payload):
        data=json.dumps(payload, separators=(",", ":")).encode()
        try:
            self.send_response(200)
            self.send_header("Content-Type","application/json")
            self.send_header("Content-Length",str(len(data)))
            self.send_header("Access-Control-Allow-Origin","*")
            self.send_header("Cache-Control","no-cache")
            self.end_headers(); self.wfile.write(data)
        except Exception: pass

    def do_GET(self):
        raw_path = self.path
        p, _, qs = raw_path.partition("?")
        compact = ("compact=1" in qs)

        if p in ("/data","/channels"):
            with dll_lock:
                self._json({"floats":dll_state["floats"],"channels":dll_state["channels"],
                    "virtual":dll_state["virtual"],"all_floats":dll_state["all_floats"],
                    "connected":dll_state["connected"],"loco":dll_state["loco"]})

        elif p=="/data/all":
            with dll_lock:
                ch=dict(dll_state["channels"]); conn=dll_state["connected"]
                loco=dll_state["loco"];          virtual=dict(dll_state["virtual"])
                floats=[] if compact else list(dll_state["floats"])
            with ocr_lock:
                ocr_vp=ocr_state["permitted_speed"]
                ocr_ok=ocr_state["connected"]
                ocr_user=ocr_state.get("user_enabled", True)
                ocr_raw=ocr_state.get("raw_text", "")
            with signal_lock:
                hud_detected = bool(SIGNAL_STATE_TRACKER.get("hud_detected", False))
                sig_info = {
                    "active": SIGNAL_STATE_TRACKER["active"],
                    "state": SIGNAL_STATE_TRACKER["signal_state"],
                    "target_speed": SIGNAL_STATE_TRACKER["target_speed"],
                    "distance": round(SIGNAL_STATE_TRACKER["distance_to_signal"], 1),
                    "ma_distance": round(SIGNAL_STATE_TRACKER["distance_to_signal"], 1),
                    "trip": SIGNAL_STATE_TRACKER["trip"],
                    "source": SIGNAL_STATE_TRACKER["source"],
                    "ssp_ahead": list(SIGNAL_STATE_TRACKER.get("ssp_ahead", [])),
                }
                
            trains={name: build_train_data(name, profile, ch,
                        ocr_vp=ocr_vp if profile.get("ocr_permitted") else 0.0,
                        ocr_connected=ocr_ok if profile.get("ocr_permitted") else False,
                        ocr_user_enabled=ocr_user,
                        route_frame=virtual.get("playerRoute"))
                    for name,profile in TRAIN_PROFILES.items()}
            if compact:
                out_ch = {k: v for k, v in ch.items() if (
                    k.startswith(("Polaris_", "LZB", "ERTMS_", "ASFA", "ASFAD", "LED_VEL_", "Speed", "vSpeed", "CabSpeed", "Target", "Raw", "Doors", "Vigil", "Sifa", "Emergency", "Virtual", "TrainBrake", "Throttle", "Regulator", "Power", "LineSpeed", "MaxSpeed", "VSoll", "ATF", "AWS", "DSD", "Notbremse", "Pantograph", "TVM_", "ETCS", "ATC", "MFD1_", "SG_"))
                    or k in ("verde", "amarillo", "rojo", "freno", "sobrevelocidad1", "sobrevelocidad2", "Pasonivel", "desviada", "tunnel", "EOA", "TPWS", "Emergency", "Brake", "BrakeForce", "DistanceToTarget", "DistanceToGo", "AFB_Speed", "SpeedSet", "DoorOpenCloseRight")
                )}
            else:
                out_ch = ch
            self._json({"connected":conn,"loco":loco,"virtual":virtual,
                "playerRoute":virtual.get("playerRoute"),
                "channels":out_ch,"floats":floats,"lzbActive":virtual.get("lzbActive", False),
                "signal": sig_info,
                "ocr":{
                    "permitted_speed": ocr_vp,
                    "connected": ocr_ok,
                    "user_enabled": ocr_user,
                    "signal_distance": sig_info["distance"] if hud_detected else 0.0,
                    "signal_state": sig_info["state"] if hud_detected else "UNKNOWN",
                    "hud_detected": hud_detected,
                    "raw_text": ocr_raw
                },"trains":trains})

        elif p=="/data/trainb":
            with ocr_lock:
                self._json({"permitted_speed":ocr_state["permitted_speed"],
                            "connected":ocr_state["connected"]})

        elif p in ("/config/trainb", "/config/ocr/calibrate"):
            cal_script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "calibrate.py")
            if os.path.exists(cal_script):
                try:
                    import subprocess
                    subprocess.Popen([sys.executable, cal_script], creationflags=getattr(subprocess, 'CREATE_NEW_CONSOLE', 0))
                except Exception as e:
                    print(f"[OCR] Error lanzando calibrador interactivo: {e}")
            self._json({"status":"Abriendo calibrador interactivo de pantalla..."})

        elif p=="/config/ocr/on":
            load_ocr_region()
            with ocr_lock: ocr_state["user_enabled"] = True
            self._json({"status":"OCR ON y regiones recargadas"})

        elif p=="/config/ocr/off":
            with ocr_lock: ocr_state["user_enabled"] = False
            self._json({"status":"OCR OFF"})

        elif p=="/profiles":
            self._json({k:list(v.keys()) for k,v in TRAIN_PROFILES.items()})
        else:
            self._empty(404)

def main():
    server = ThreadingHTTPServer(("0.0.0.0", HTTP_PORT), BridgeHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print(f"[BRIDGE] Servidor HTTP activo en puerto {HTTP_PORT} (ThreadingHTTPServer)")

    load_ocr_region()
    threading.Thread(target=ocr_loop,daemon=True).start()

    dll_path=find_dll()
    rw_root=get_railworks_root(dll_path)
    if dll_path:
        dll=load_dll(dll_path)
        if dll:
            dll.SetRailSimConnected(True)
            dll.SetRailDriverConnected(True)
            threading.Thread(target=reader_loop,args=(dll, rw_root),daemon=True).start()
    
    global _trigger_ocr_cfg
    _trigger_ocr_cfg = False
    
    try:
        while True: 
            if _trigger_ocr_cfg:
                configure_ocr_region()
                _trigger_ocr_cfg = False
            time.sleep(0.2)
    except KeyboardInterrupt:
        if dll_path and dll:
            dll.SetRailSimConnected(False)
            dll.SetRailDriverConnected(False)
        server.server_close()

if __name__=="__main__":
    main()
