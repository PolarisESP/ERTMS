import React, { useEffect, useRef } from 'react';
import {
  ETCS_COLORS,
  getAngleForSpeed,
  SpeedoScale,
} from '../../utils/etcs';
import { TrainData } from '../../hooks/useActiveTrainData';

interface SpeedometerProps {
  data: TrainData;
  size: number;
  fsEnabled: boolean;
  phase: 'none' | 'preview' | 'braking';
  permitted: number;
  maxSpeed?: SpeedoScale;
}

const BAR_W_PX         = 58;  // total width of the bar column
const DIVIDER_W        = 2;   // divider line width
const OVERSPEED_MARGIN = 0.5; // +0.5 km/h hysteresis before showing yellow overspeed
const OVERSPEED_RED    = 5.0; // > +5.0 km/h switches needle and arc to red
const DESKTOP_SMOOTH_TAU_S = 0.014; // ~14 ms de-jitter so discrete 1 km/h steps glide smoothly
const MOBILE_SMOOTH_TAU_S  = 0.018; // ~18 ms Wi-Fi de-jitter without trailing behind real speed
const DIST_SMOOTH_TAU_S    = 0.032; // ~32 ms distance-bar smoothing between telemetry commits

export const Speedometer: React.FC<SpeedometerProps> = ({ data, size, fsEnabled, phase, permitted, maxSpeed = 400 }) => {
  const dialBgRef = useRef<HTMLCanvasElement>(null);
  const dialRef   = useRef<HTMLCanvasElement>(null);
  const barRef    = useRef<HTMLCanvasElement>(null);

  const latestRef = useRef({ data, size, fsEnabled, phase, permitted, maxSpeed });
  latestRef.current = { data, size, fsEnabled, phase, permitted, maxSpeed };

  const displaySpeedRef = useRef<number>(Math.max(0, data.currentSpeed));
  const displayDistRef  = useRef<number>(Math.max(0, data.targetDistance));
  const dirtyRef        = useRef<boolean>(true);
  const rafRef          = useRef<number | null>(null);
  const lastFrameTsRef  = useRef<number>(0);

  // ── Static dial ticks & numbers (only re-rendered when size changes) ─────────
  useEffect(() => {
    const bgCanvas = dialBgRef.current;
    if (!bgCanvas) return;
    const ctx = bgCanvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const r  = size / 2 - 50;

    const speeds      = Array.from({ length: Math.floor(maxSpeed / 10) + 1 }, (_, i) => i * 10);
    const majorSpeeds =
      maxSpeed === 140 ? [0, 20, 40, 60, 80, 100, 120, 140] :
      maxSpeed === 180 ? [0, 20, 40, 60, 80, 100, 120, 140, 160, 180] :
      maxSpeed === 200 ? [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200] :
      maxSpeed === 250 ? [0, 50, 100, 150, 200, 250] :
      [0, 50, 100, 150, 200, 300, 400];

    speeds.forEach(s => {
      const angle   = getAngleForSpeed(s, maxSpeed);
      const isMajor = majorSpeeds.includes(s);
      const startR  = r + 7.5;
      const tickLen = isMajor ? 15 : 8;
      const innerR  = r - tickLen;

      ctx.beginPath();
      ctx.moveTo(cx + startR * Math.cos(angle), cy + startR * Math.sin(angle));
      ctx.lineTo(cx + innerR * Math.cos(angle), cy + innerR * Math.sin(angle));
      ctx.strokeStyle = ETCS_COLORS.WHITE;
      ctx.lineWidth   = isMajor ? 4 : 3;
      ctx.stroke();

      if (isMajor) {
        ctx.fillStyle    = ETCS_COLORS.WHITE;
        ctx.font         = maxSpeed <= 200 ? 'bold 17px Arial, sans-serif' : 'bold 19px Arial, sans-serif';
        ctx.textAlign    = 'center';
        ctx.textBaseline = 'middle';
        const textR = r - 32;
        ctx.fillText(s.toString(), cx + textR * Math.cos(angle), cy + textR * Math.sin(angle));
      }
    });
    dirtyRef.current = true;
  }, [size, maxSpeed]);

  // ── Bar painter (called from 60fps rAF loop and on prop changes) ────────────
  const paintBar = (targetDistance: number) => {
    const { size: H, fsEnabled: fs, phase: ph } = latestRef.current;
    const canvas = barRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = BAR_W_PX;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = ETCS_COLORS.BG;
    ctx.fillRect(0, 0, W, H);

    if (!fs) return;

    const hasTarget = targetDistance > 0 && targetDistance <= 35000;
    const BAR_W   = 10;
    const BX      = W - BAR_W - 4;
    const BAR_BOT = H - 72;
    const LABEL_Y = Math.round(H / 2 + (H / 2 - 50) * Math.sin(1.25 * Math.PI));
    const BAR_H   = BAR_BOT - LABEL_Y;

    const MAX = targetDistance > 16000 ? 32000 : targetDistance > 8000 ? 16000 : targetDistance > 4000 ? 8000 : 4000;

    ctx.fillStyle = '#061527';
    ctx.fillRect(BX, LABEL_Y, BAR_W, BAR_BOT - LABEL_Y);
    ctx.strokeStyle = '#22344a';
    ctx.lineWidth = 1;
    ctx.strokeRect(BX - 0.5, LABEL_Y - 0.5, BAR_W + 1, BAR_BOT - LABEL_Y + 1);

    const scalePoints = MAX >= 32000
      ? [0, 1000, 2000, 4000, 8000, 16000, 32000]
      : MAX >= 16000
      ? [0, 500, 1000, 2000, 4000, 8000, 16000]
      : MAX >= 8000
      ? [0, 200, 500, 1000, 2000, 4000, 8000]
      : [0, 100, 200, 500, 1000, 2000, 4000];

    const TICK_END_X = BX - 3;
    const TICK_W_MAJ = 10;
    const TICK_W_MIN = 5;

    ctx.font         = 'bold 8.5px monospace, sans-serif';
    ctx.textAlign    = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < scalePoints.length; i++) {
      const pt = scalePoints[i];
      const ratio = Math.pow(pt / MAX, 0.5);
      const y = Math.round(BAR_BOT - ratio * BAR_H);

      ctx.beginPath();
      ctx.moveTo(TICK_END_X - TICK_W_MAJ, y);
      ctx.lineTo(TICK_END_X, y);
      ctx.strokeStyle = '#c0c8d0';
      ctx.lineWidth   = 1.2;
      ctx.stroke();

      const label = pt >= 10000 ? `${pt / 1000}k` : pt.toString();
      ctx.fillStyle = '#8899aa';
      ctx.fillText(label, TICK_END_X - TICK_W_MAJ - 3, y);

      if (i < scalePoints.length - 1) {
        const nextPt = scalePoints[i + 1];
        const midPt = (pt + nextPt) / 2;
        const midRatio = Math.pow(midPt / MAX, 0.5);
        const midY = Math.round(BAR_BOT - midRatio * BAR_H);

        ctx.beginPath();
        ctx.moveTo(TICK_END_X - TICK_W_MIN, midY);
        ctx.lineTo(TICK_END_X, midY);
        ctx.strokeStyle = '#4c5d73';
        ctx.lineWidth   = 1.0;
        ctx.stroke();
      }
    }

    if (hasTarget) {
      const d        = Math.max(0, Math.min(MAX, targetDistance));
      const ratio    = Math.pow(d / MAX, 0.5);
      const fH       = ratio * BAR_H;
      const fY       = BAR_BOT - fH;

      const inBrakingCurve = ph === 'braking';
      ctx.fillStyle = inBrakingCurve ? ETCS_COLORS.YELLOW : '#d2d6d9';
      ctx.fillRect(BX, fY, BAR_W, fH);

      const distM = Math.round(targetDistance);
      ctx.font = 'bold 12px Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = inBrakingCurve ? ETCS_COLORS.YELLOW : ETCS_COLORS.WHITE;
      ctx.fillText(distM + ' m', W - 2, LABEL_Y - 8, W - 4);
    }
  };

  // ── Unified 60fps de-jittered glide on Desktop (14ms) and Mobile (18ms) ─────
  useEffect(() => {
    dirtyRef.current = true;
    const isDesktopApp = typeof window !== 'undefined' && Boolean((window as any).electronAPI?.isElectron);
    const speedTau = isDesktopApp ? DESKTOP_SMOOTH_TAU_S : MOBILE_SMOOTH_TAU_S;

    const paintDial = (speedNow: number) => {
      const { data: d, size: s, fsEnabled: fs, phase: ph, permitted: perm } = latestRef.current;
      const canvas = dialRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      ctx.clearRect(0, 0, s, s);
      const cx = s / 2;
      const cy = s / 2;
      const r  = s / 2 - 50;
      const needleColor = getNeedleColor(speedNow, d, fs, ph, perm);
      if (fs || d.speedLimit > 0) drawSupervision(ctx, cx, cy, r, d, speedNow, ph, perm);
      drawNeedle(ctx, cx, cy, r, speedNow, needleColor);
      const digitalVal = d.currentSpeed < 0.5 && speedNow < 0.5 ? 0 : speedNow;
      drawDigitalSpeed(ctx, cx, cy, digitalVal, needleColor);
    };

    const drawFrame = (ts: number) => {
      const { data: d } = latestRef.current;
      const dt = lastFrameTsRef.current > 0 ? Math.min(0.1, (ts - lastFrameTsRef.current) / 1000) : 0.016;
      lastFrameTsRef.current = ts;

      const target = Math.max(0, d.currentSpeed);
      const curr = displaySpeedRef.current;
      const diff = target - curr;

      let next = target;
      if (Math.abs(diff) > 0.05 && Math.abs(diff) <= 30) {
        const alpha = 1 - Math.exp(-dt / speedTau);
        next = curr + diff * alpha;
      }
      if (target === 0 && next < 0.25) next = 0;

      const targetDist = Math.max(0, d.targetDistance);
      const currDist = displayDistRef.current;
      const distDiff = targetDist - currDist;
      let nextDist = targetDist;
      if (targetDist > 0 && currDist > 0 && Math.abs(distDiff) > 0.1 && Math.abs(distDiff) <= 45) {
        const distAlpha = 1 - Math.exp(-dt / DIST_SMOOTH_TAU_S);
        nextDist = currDist + distDiff * distAlpha;
      }

      const stillMoving = Math.abs(target - next) > 0.03 || Math.abs(targetDist - nextDist) > 0.2;
      const speedChanged = dirtyRef.current || Math.abs(next - curr) > 0.005;
      const distChanged = dirtyRef.current || Math.abs(nextDist - currDist) > 0.05;
      displaySpeedRef.current = next;
      displayDistRef.current = nextDist;

      if (speedChanged || distChanged) {
        dirtyRef.current = false;
        if (speedChanged) paintDial(next);
        if (distChanged) paintBar(nextDist);
      }

      if (stillMoving) {
        rafRef.current = requestAnimationFrame(drawFrame);
      } else {
        rafRef.current = null;
        lastFrameTsRef.current = 0;
      }
    };

    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(drawFrame);
    }
  }, [data.currentSpeed, data.targetDistance, data.speedLimit, data.targetSpeed, data.signalTrip, size, fsEnabled, phase, permitted, maxSpeed]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ── Dial helpers ──────────────────────────────────────────────────────────
  const getNeedleColor = (
    speed: number,
    d: TrainData,
    fs: boolean,
    ph: 'none' | 'preview' | 'braking',
    perm: number,
  ): string => {
    if (d.signalTrip) return ETCS_COLORS.RED;

    const effectivePermitted = fs ? perm : d.speedLimit;
    const needleInCurve = ph === 'braking' && speed >= d.targetSpeed;

    if (effectivePermitted > 0) {
      if (speed > effectivePermitted + OVERSPEED_RED) return ETCS_COLORS.RED;
      if (speed > effectivePermitted + OVERSPEED_MARGIN || needleInCurve) return ETCS_COLORS.YELLOW;
    }
    return ETCS_COLORS.WHITE;
  };

  const drawSupervision = (
    ctx: CanvasRenderingContext2D,
    cx: number, cy: number, r: number,
    d: TrainData,
    speedNow: number,
    ph: 'none' | 'preview' | 'braking',
    permittedSpeed: number,
  ) => {
    const { speedLimit, targetSpeed } = d;
    const isTargetActive = ph !== 'none';
    const inBrakingCurve = ph === 'braking';
    const limitToDraw = isTargetActive ? permittedSpeed : speedLimit;

    const scaleMax = latestRef.current.maxSpeed;
    const outerR  = r + 15;
    const arcEdge = outerR + 5;

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, getAngleForSpeed(0, scaleMax), getAngleForSpeed(limitToDraw, scaleMax));
    ctx.strokeStyle = '#4c566a';
    ctx.lineWidth   = 8;
    ctx.stroke();

    const limitAngle = getAngleForSpeed(limitToDraw, scaleMax);
    ctx.beginPath();
    ctx.moveTo(cx + arcEdge * Math.cos(limitAngle), cy + arcEdge * Math.sin(limitAngle));
    ctx.lineTo(cx + (arcEdge - 20) * Math.cos(limitAngle), cy + (arcEdge - 20) * Math.sin(limitAngle));
    ctx.strokeStyle = ETCS_COLORS.GREY;
    ctx.lineWidth   = 5;
    ctx.stroke();

    if (isTargetActive) {
      const targetColor = inBrakingCurve ? ETCS_COLORS.YELLOW : '#d2d6d9';
      const targetAngle = getAngleForSpeed(targetSpeed, scaleMax);

      if (!inBrakingCurve) {
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, targetAngle, limitAngle);
        ctx.strokeStyle = targetColor;
        ctx.lineWidth = 10;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(cx + (outerR + 5) * Math.cos(targetAngle), cy + (outerR + 5) * Math.sin(targetAngle));
      ctx.lineTo(cx + (outerR - 15) * Math.cos(targetAngle), cy + (outerR - 15) * Math.sin(targetAngle));
      ctx.strokeStyle = targetColor;
      ctx.lineWidth   = 6;
      ctx.stroke();

      ctx.fillStyle = targetColor;
      ctx.beginPath();
      ctx.moveTo(cx + (outerR - 12) * Math.cos(targetAngle), cy + (outerR - 12) * Math.sin(targetAngle));
      ctx.lineTo(
        cx + (outerR - 2) * Math.cos(targetAngle - 0.05),
        cy + (outerR - 2) * Math.sin(targetAngle - 0.05)
      );
      ctx.lineTo(
        cx + (outerR - 2) * Math.cos(targetAngle + 0.05),
        cy + (outerR - 2) * Math.sin(targetAngle + 0.05)
      );
      ctx.closePath();
      ctx.fill();
    }

    if (inBrakingCurve) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, getAngleForSpeed(targetSpeed, scaleMax), getAngleForSpeed(permittedSpeed, scaleMax));
      ctx.strokeStyle = ETCS_COLORS.YELLOW;
      ctx.lineWidth   = 10;
      ctx.stroke();

      const permAngle = getAngleForSpeed(permittedSpeed, scaleMax);
      ctx.beginPath();
      ctx.moveTo(cx + arcEdge * Math.cos(permAngle), cy + arcEdge * Math.sin(permAngle));
      ctx.lineTo(cx + (arcEdge - 20) * Math.cos(permAngle), cy + (arcEdge - 20) * Math.sin(permAngle));
      ctx.strokeStyle = ETCS_COLORS.YELLOW;
      ctx.lineWidth   = 7;
      ctx.stroke();
    }

    if (speedNow > limitToDraw + OVERSPEED_MARGIN) {
      const redThreshold = limitToDraw + OVERSPEED_RED;
      const permAngle = getAngleForSpeed(limitToDraw, scaleMax);
      const cappedSpeed = Math.min(scaleMax, speedNow);
      const speedAngle = getAngleForSpeed(cappedSpeed, scaleMax);

      if (speedNow <= redThreshold) {
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, permAngle, speedAngle);
        ctx.strokeStyle = ETCS_COLORS.YELLOW;
        ctx.lineWidth   = 10;
        ctx.stroke();
      } else {
        const redAngle = getAngleForSpeed(Math.min(scaleMax, redThreshold), scaleMax);
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, permAngle, redAngle);
        ctx.strokeStyle = ETCS_COLORS.YELLOW;
        ctx.lineWidth   = 10;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, outerR, redAngle, speedAngle);
        ctx.strokeStyle = ETCS_COLORS.RED;
        ctx.lineWidth   = 10;
        ctx.stroke();
      }
    }
  };

  const drawNeedle = (
    ctx: CanvasRenderingContext2D,
    cx: number, cy: number, r: number,
    speed: number,
    color: string,
  ) => {
    const angle = getAngleForSpeed(speed, latestRef.current.maxSpeed);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(r - 82, -5);
    ctx.bezierCurveTo(r - 52, -5, r - 52, -2, r - 42, -2);
    ctx.lineTo(r - 14, -2);
    ctx.lineTo(r - 14, 2);
    ctx.lineTo(r - 42, 2);
    ctx.bezierCurveTo(r - 52, 2, r - 52, 5, r - 82, 5);
    ctx.lineTo(0, 5);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  const drawDigitalSpeed = (
    ctx: CanvasRenderingContext2D,
    cx: number, cy: number,
    speed: number,
    needleColor: string,
  ) => {
    ctx.fillStyle    = (needleColor === ETCS_COLORS.RED || needleColor === ETCS_COLORS.ORANGE) ? ETCS_COLORS.WHITE : ETCS_COLORS.BLACK;
    ctx.font         = 'bold 21px Arial, sans-serif';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.round(speed).toString(), cx, cy);
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', width: size + BAR_W_PX + DIVIDER_W, height: size }}>
      <canvas
        ref={barRef}
        width={BAR_W_PX}
        height={size}
        style={{ flexShrink: 0 }}
      />

      <div style={{
        width:      0.5,
        alignSelf:  'flex-start',
        marginTop:  70,
        height:     300,
        background: ETCS_COLORS.DARK_GREY,
        flexShrink: 0,
        marginLeft: 5.5,
      }} />

      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <canvas
          ref={dialBgRef}
          width={size}
          height={size}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        />
        <canvas
          ref={dialRef}
          width={size}
          height={size}
          style={{ position: 'absolute', inset: 0 }}
        />
      </div>
    </div>
  );
};
