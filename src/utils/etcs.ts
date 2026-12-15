export const ETCS_COLORS = {
  BG: "#031122",
  BG2: "#071c35",
  LINE: "#2e3440",
  GREY: "#969696",
  DARK_GREY: "#3b404e",
  WHITE: "#ffffff",
  YELLOW: "#dfb100",
  ORANGE: "#e47100",
  RED: "#bf0000",
  BLACK: "#000000",
  DARK_BLUE: "#0b1528",
  SHADOW: "rgba(0,0,0,0.5)",
};

// Velocidad de Liberación oficial ERTMS / ETCS (Release Speed)
export const RELEASE_SPEED = 35; // km/h

// ETCS Speedometer is non-linear.
// 0 - 200 km/h covers 0 to 180 degrees (relative to start)
// 200 - 400 km/h covers 180 to 270 degrees (relative to start)
// Start angle is usually around 135 degrees (bottom left)
export const ANGLE_START = 0.75 * Math.PI; // 135 degrees

export type SpeedoScale = 140 | 180 | 200 | 250 | 400;

export function getSpeedoScaleForTrain(train?: string | null): SpeedoScale {
  if (!train) return 400;
  const t = train.toUpperCase();
  if (t === '447' || t === 'CIVIA') return 140;
  if (t === '453') return 180;
  if (t === 'S130') return 250;
  return 400;
}

export function getAngleForSpeed(speed: number, maxScale: number = 400): number {
  const s = Math.max(0, Math.min(maxScale, speed));
  if (maxScale !== 400) {
    return ANGLE_START + (s / maxScale) * (1.5 * Math.PI);
  }
  if (s <= 200) {
    // 0-200 maps to 0-PI range
    return ANGLE_START + (s / 200) * Math.PI;
  } else {
    // 200-400 maps to PI-1.5PI range (90 degrees)
    return ANGLE_START + Math.PI + ((s - 200) / 200) * (0.5 * Math.PI);
  }
}

// Braking curve calculation (ERTMS / ETCS Subset-026)
// Returns the permitted speed (P-Curve) at a given distance from target
export function calculatePermittedSpeed(
  distToTarget: number,
  targetSpeed: number,
  gradient: number = 0,
  brakePercentage: number = 150,
  releaseSpeed: number = RELEASE_SPEED
): number {
  if (distToTarget <= 0) return targetSpeed;

  // Deceleración base de servicio ETCS/LZB suave y progresiva (especialmente en Alta Velocidad).
  // Acotamos el efecto de la pendiente en [-0.10, +0.10] m/s² y un mínimo de 0.35 m/s² para evitar
  // que cambios puntuales de rasante provoquen saltos bruscos o curvas demasiado agresivas.
  const baseDecel = Math.min(0.75, 0.42 * (Math.max(50, Math.min(250, brakePercentage)) / 100));
  const cleanGrad = Number.isFinite(gradient) && Math.abs(gradient) >= 1e-4 ? gradient : 0;
  const slopeAccel = Math.max(-0.10, Math.min(0.10, 9.81 * cleanGrad));
  const a_net = Math.max(0.35, baseDecel + slopeAccel);
  const T_REACT = 5.0;

  // Ecuación cinemática con margen de reacción T_REACT sobre Δv >= 0:
  // dist = T_REACT * (v_perm - v_target) + (v_perm² - v_target²) / (2 * a_net)
  const v_target_ms = targetSpeed / 3.6;
  const b = a_net * T_REACT + v_target_ms;
  const v_permitted_ms = Math.max(
    v_target_ms,
    -a_net * T_REACT + Math.sqrt(Math.max(0, b * b + 2 * a_net * distToTarget))
  );
  const v_permitted_kmh = v_permitted_ms * 3.6;

  // Si la meta es parada (0 km/h), la curva desciende hasta la Velocidad de Liberación (35 km/h)
  // para permitir la aproximación al pie de la señal/baliza sin disparo indebido
  if (targetSpeed === 0 && distToTarget > 0) {
    return Math.max(releaseSpeed, v_permitted_kmh);
  }

  return v_permitted_kmh;
}

// Curva EBI (Emergency Brake Intervention): +10 km/h o +11% por encima de la velocidad permitida
export function calculateEBISpeed(permittedSpeed: number): number {
  return Math.max(permittedSpeed + 10, permittedSpeed * 1.11);
}

// Curva SBI (Service Brake Intervention): +6 km/h o +7%
export function calculateSBISpeed(permittedSpeed: number): number {
  return Math.max(permittedSpeed + 6, permittedSpeed * 1.07);
}

// Curva de Advertencia (Warning): +4 km/h o +3%
export function calculateWarningSpeed(permittedSpeed: number): number {
  return permittedSpeed <= 100 ? permittedSpeed + 4 : permittedSpeed * 1.03;
}
