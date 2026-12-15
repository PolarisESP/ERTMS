#!/usr/bin/env python3
"""
Calibrador interactivo del HUD F3 para ERTMS
Permite seleccionar:
1. Región de Semáforo y Distancia (en el HUD F3 abajo a la izquierda).
2. Región del Círculo de Velocidad (velocidad actual y límite de vía, ej. 300).
"""

import sys, os, json
import tkinter as tk

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(BASE_DIR, "config.json")

def load_config():
    if os.path.isfile(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}

def save_config(updates):
    cfg = load_config()
    cfg.update(updates)
    try:
        with open(CONFIG_FILE, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=4)
        print(f"[OK] Archivo config.json actualizado con exito.")
    except Exception as e:
        print(f"[ERROR] No se pudo guardar config.json: {e}")

class RegionSelector:
    def __init__(self, prompt_text=""):
        self.result = None
        self.prompt_text = prompt_text

    def select(self):
        root = tk.Tk()
        root.attributes("-fullscreen", True)
        root.attributes("-alpha", 0.35)
        root.attributes("-topmost", True)
        root.config(cursor="crosshair", bg="black")
        canvas = tk.Canvas(root, bg="black", highlightthickness=0)
        canvas.pack(fill=tk.BOTH, expand=True)
        sw = root.winfo_screenwidth()
        
        canvas.create_text(sw//2, 60, justify="center", fill="#00FFB3",
            font=("Segoe UI", 16, "bold"), text=self.prompt_text)
        
        x0=y0=x1=y1=0
        drawing = [False]
        rid = [None]

        def press(e):
            nonlocal x0,y0
            x0, y0 = e.x, e.y
            drawing[0] = True
            if rid[0]: canvas.delete(rid[0])

        def drag(e):
            if not drawing[0]: return
            if rid[0]: canvas.delete(rid[0])
            rid[0] = canvas.create_rectangle(x0, y0, e.x, e.y, outline="#00FFB3", width=3, fill="#002211")

        def release(e):
            nonlocal x1, y1
            x1, y1 = e.x, e.y
            drawing[0] = False
            root.destroy()

        def esc(e):
            nonlocal x0,y0,x1,y1
            x0=y0=x1=y1=0
            root.destroy()

        canvas.bind("<ButtonPress-1>", press)
        canvas.bind("<B1-Motion>", drag)
        canvas.bind("<ButtonRelease-1>", release)
        root.bind("<Escape>", esc)
        root.mainloop()

        x = min(x0, x1)
        y = min(y0, y1)
        w = abs(x1 - x0)
        h = abs(y1 - y0)

        if w > 10 and h > 10:
            self.result = {
                "left": int(x),
                "top": int(y),
                "width": int(w),
                "height": int(h),
            }
        return self.result

def main():
    print("="*60)
    print("CALIBRADOR INTERACTIVO DEL HUD F3 DE TRAIN SIMULATOR")
    print("="*60)
    print("Asegurate de tener Train Simulator abierto con el HUD F3 visible.")
    print("Aparecera una pantalla semitransparente con una cruz de raton.")
    print("-" * 60)

    p1 = RegionSelector(
        "PASO 1 DE 2: Arrastra un rectangulo sobre el SEMAFORO y la DISTANCIA en el HUD F3\n"
        "(El icono del semaforo con luz verde/amarilla/roja y los digitos de distancia, ej. '2.7km') | ESC para saltar"
    ).select()

    p2 = RegionSelector(
        "PASO 2 DE 2: Arrastra un rectangulo sobre el CIRCULO DE VELOCIDAD o limite de via en el HUD F4 / F3\n"
        "(El circulo gris a la derecha del reloj, o directamente los digitos del limite inferior ej. 70 o 300) | ESC para saltar"
    ).select()

    updates = {}
    if p1:
        updates["ocr_region_signal"] = p1
        updates["ocr_region_trainb"] = p1
        print(f"[OK] Paso 1 (Semaforo y Distancia) calibrado: {p1}")
    else:
        print("[AVISO] Paso 1 omitido.")

    if p2:
        updates["ocr_region_speed"] = p2
        print(f"[OK] Paso 2 (Circulo de Velocidad) calibrado: {p2}")
    else:
        print("[AVISO] Paso 2 omitido.")

    if updates:
        save_config(updates)
        print("\nCalibracion completada con exito. Los datos se han guardado.")
        # Notificar al servidor en ejecucion si esta activo
        try:
            import urllib.request
            urllib.request.urlopen("http://127.0.0.1:8085/config/ocr/on", timeout=1)
            print("[INFO] Notificado al servidor de telemetria en tiempo real.")
        except Exception:
            pass
    else:
        print("\nNo se guardo ninguna region.")

if __name__ == "__main__":
    main()
