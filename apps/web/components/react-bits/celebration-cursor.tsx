// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- vendored file, kept as React Bits ships it
// @ts-nocheck -- vendored React Bits component, written without noUncheckedIndexedAccess.
"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

export type CelebrationCursorShape = "rect" | "square" | "strip" | "circle" | "triangle";

export interface CelebrationCursorProps {
  colors?: string[];
  shapes?: CelebrationCursorShape[];
  size?: number;
  sizeVariance?: number;
  aspect?: number;
  density?: number;
  spread?: number;
  inherit?: number;
  gravity?: number;
  drag?: number;
  flutter?: number;
  spin?: number;
  wind?: number;
  turbulence?: number;
  life?: number;
  fade?: number;
  shading?: number;
  sheen?: number;
  opacity?: number;
  settle?: boolean;
  burst?: boolean;
  burstCount?: number;
  burstPower?: number;
  burstSpread?: number;
  maxPieces?: number;
  autoplay?: boolean;
  autoplaySpeed?: number;
  idleDelay?: number;
  intro?: boolean;
  interactive?: boolean;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export interface CelebrationCursorHandle {
  burst: (x?: number, y?: number, angle?: number) => void;
  cannons: () => void;
  clear: () => void;
}

type Settings = Required<Omit<CelebrationCursorProps, "className" | "style" | "children">> & {
  reduced: boolean;
};

interface Controller {
  sync: () => void;
  burst: (x?: number, y?: number, angle?: number) => void;
  cannons: () => void;
  clear: () => void;
  destroy: () => void;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  qw: number;
  qx: number;
  qy: number;
  qz: number;
  wx: number;
  wy: number;
  wz: number;
  w: number;
  h: number;
  shape: number;
  tint: number;
  born: number;
  life: number;
  free: number;
  landed: number;
}

interface Shot {
  at: number;
  x: number;
  y: number;
  angle: number;
  count: number;
  power: number;
  spread: number;
}

type Source = "none" | "pointer" | "ghost";

const SHAPES: CelebrationCursorShape[] = ["rect", "square", "strip", "circle", "triangle"];
const TAU = Math.PI * 2;
const LIGHT = { x: -0.42, y: -0.58, z: 0.7 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);

const createRandom = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

let probe: CanvasRenderingContext2D | null = null;

const readColor = (value: string, fallback: Rgb): Rgb => {
  if (typeof document === "undefined" || !value) return fallback;
  if (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    !CSS.supports("color", value)
  )
    return fallback;
  if (!probe) {
    const surface = document.createElement("canvas");
    surface.width = 1;
    surface.height = 1;
    probe = surface.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return fallback;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#000";
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const data = probe.getImageData(0, 0, 1, 1).data;
  return { r: data[0], g: data[1], b: data[2] };
};

const subscribeToMotion = (notify: () => void) => {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

const readMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const createCelebration = (
  root: HTMLElement,
  settingsRef: { current: Settings },
): Controller | null => {
  const doc = root.ownerDocument;
  const view = doc.defaultView ?? window;
  const canvas = doc.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:20";
  root.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return null;
  }
  const fine = view.matchMedia("(pointer: fine)");
  const S = () => settingsRef.current;
  const now = () => performance.now() / 1000;
  const random = createRandom(0x2c51e7);

  let pieces: Piece[] = [];
  const shots: Shot[] = [];
  let palette: Rgb[] = [];
  let paletteKey = "";
  let raf = 0;
  let timer = 0;
  let last = 0;
  let destroyed = false;
  let visible = true;
  let seenOnce = false;
  let width = 1;
  let height = 1;
  let ratio = 1;
  let source: Source = "none";
  let painted = false;
  let carry = 0;

  const pointer = { x: 0, y: 0, inside: false, seen: false, leftAt: -1e9 };
  const emitter = { x: 0, y: 0, vx: 0, vy: 0, on: false };
  const touch = { x: 0, y: 0, at: 0, live: false };
  const ghost = { clock: 0, phase: random() * 40, ox: 0, oy: 0, nextBurst: 0 };

  const followable = () => {
    const s = S();
    return s.interactive && !s.disabled && !s.reduced && fine.matches;
  };

  const layout = () => {
    const rect = root.getBoundingClientRect();
    const nextWidth = Math.max(1, rect.width);
    const nextHeight = Math.max(1, rect.height);
    const nextRatio = Math.min(view.devicePixelRatio || 1, 2);
    if (
      Math.abs(nextWidth - width) < 0.5 &&
      Math.abs(nextHeight - height) < 0.5 &&
      nextRatio === ratio &&
      canvas.width > 1
    )
      return;
    width = nextWidth;
    height = nextHeight;
    ratio = nextRatio;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    painted = true;
  };

  const colours = () => {
    const s = S();
    const list =
      Array.isArray(s.colors) && s.colors.length > 0 ? s.colors : ["#5227FF", "#FF9FFC", "#B19EEF"];
    let computed = "";
    const resolved = list.map((value) => {
      const trimmed = (value ?? "").trim();
      if (trimmed && trimmed.toLowerCase() !== "currentcolor") return trimmed;
      if (!computed) computed = view.getComputedStyle(root).color;
      return computed;
    });
    const key = resolved.join("|");
    if (key === paletteKey) return;
    paletteKey = key;
    palette = resolved.map((value) => readColor(value, { r: 82, g: 39, b: 255 }));
  };

  const shapePool = () => {
    const list = Array.isArray(S().shapes) ? S().shapes : [];
    const pool = list.map((shape) => SHAPES.indexOf(shape)).filter((index) => index >= 0);
    return pool.length > 0 ? pool : [0, 2, 3];
  };

  const spawn = (
    x: number,
    y: number,
    vx: number,
    vy: number,
    twist: number,
    free: number,
    time: number,
    pool: number[],
  ) => {
    const s = S();
    const shape = pool[Math.floor(random() * pool.length)] ?? 0;
    const base =
      clamp(finite(s.size, 14), 2, 60) *
      (1 + clamp(finite(s.sizeVariance, 0.4), 0, 1) * (random() * 2 - 1) * 0.6);
    const aspect = clamp(finite(s.aspect, 0.55), 0.1, 1);
    let w = base * aspect;
    let h = base;
    if (shape === 1) {
      w = base * 0.72;
      h = base * 0.72;
    } else if (shape === 2) {
      w = base * 0.24;
      h = base * 1.9;
    } else if (shape === 3) {
      w = base * 0.8;
      h = base * 0.8;
    } else if (shape === 4) {
      w = base * 0.92;
      h = base * 0.86;
    }
    const u1 = random();
    const u2 = random() * TAU;
    const u3 = random() * TAU;
    const a = Math.sqrt(1 - u1);
    const b = Math.sqrt(u1);
    const theta = random() * TAU;
    const phi = Math.acos(random() * 2 - 1);
    const rate = clamp(finite(s.spin, 1), 0, 4) * twist * (3 + 6 * random());
    pieces.push({
      x,
      y,
      vx,
      vy,
      qw: b * Math.cos(u3),
      qx: a * Math.sin(u2),
      qy: a * Math.cos(u2),
      qz: b * Math.sin(u3),
      wx: Math.sin(phi) * Math.cos(theta) * rate,
      wy: Math.sin(phi) * Math.sin(theta) * rate,
      wz: Math.cos(phi) * rate,
      w,
      h,
      shape,
      tint: Math.floor(random() * Math.max(1, palette.length)),
      born: time,
      life: clamp(finite(s.life, 6), 0.5, 20) * (0.75 + 0.5 * random()),
      free: free * (0.75 + 0.5 * random()),
      landed: -1,
    });
  };

  const trail = (x0: number, y0: number, x1: number, y1: number, time: number) => {
    const s = S();
    const distance = Math.hypot(x1 - x0, y1 - y0);
    if (distance <= 0) return;
    carry += (distance * clamp(finite(s.density, 1), 0, 6)) / 7;
    const count = Math.min(Math.floor(carry), 60);
    carry -= Math.floor(carry);
    if (count <= 0) return;
    const pool = shapePool();
    const spread = clamp(finite(s.spread, 1), 0, 4);
    const inherit = clamp(finite(s.inherit, 0.25), 0, 1.5);
    for (let k = 0; k < count; k++) {
      const f = (k + random()) / count;
      const angle = random() * TAU;
      const speed = spread * (40 + 120 * random());
      spawn(
        x0 + (x1 - x0) * f,
        y0 + (y1 - y0) * f,
        emitter.vx * inherit + Math.cos(angle) * speed,
        emitter.vy * inherit + Math.sin(angle) * speed - 90 * spread,
        1,
        0.08,
        time,
        pool,
      );
    }
  };

  const fire = (shot: Shot, time: number) => {
    const s = S();
    if (s.disabled || s.reduced) return;
    const pool = shapePool();
    const count = Math.round(clamp(shot.count, 0, 600));
    for (let i = 0; i < count; i++) {
      const angle = shot.angle + (random() - 0.5) * shot.spread;
      const speed = shot.power * (520 + 820 * Math.pow(random(), 0.8));
      spawn(
        shot.x + (random() - 0.5) * 10,
        shot.y + (random() - 0.5) * 10,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        1.7,
        0.5,
        time,
        pool,
      );
    }
  };

  const queueBurst = (x: number, y: number, angle: number, time: number) => {
    const s = S();
    if (!s.burst || s.disabled || s.reduced) return;
    shots.push({
      at: time,
      x,
      y,
      angle,
      count: clamp(finite(s.burstCount, 120), 0, 600),
      power: clamp(finite(s.burstPower, 1), 0, 4),
      spread: (clamp(finite(s.burstSpread, 70), 0, 360) * Math.PI) / 180,
    });
  };

  const queueCannons = (time: number) => {
    const s = S();
    if (s.disabled || s.reduced) return;
    const count = clamp(finite(s.burstCount, 120), 0, 600) * 0.9;
    const power = clamp(finite(s.burstPower, 1), 0, 4) * Math.sqrt(height / 520) * 1.38;
    const spread = (50 * Math.PI) / 180;
    shots.push({
      at: time,
      x: width * 0.02,
      y: height + 6,
      angle: (-67 * Math.PI) / 180,
      count,
      power,
      spread,
    });
    shots.push({
      at: time + 0.09,
      x: width * 0.98,
      y: height + 6,
      angle: (-113 * Math.PI) / 180,
      count,
      power,
      spread,
    });
  };

  const ghostAt = (clock: number) => {
    const s = S();
    const ax = width * 0.34;
    const ay = height * 0.26;
    const reachPx = Math.max(1, Math.hypot(ax * 1.24, ay * 0.88));
    const t =
      clock * 1.1 * clamp(640 / reachPx, 0.6, 4) * clamp(finite(s.autoplaySpeed, 1), 0.1, 4) +
      ghost.phase;
    const decay = Math.exp(-clock / 0.8);
    return {
      x:
        width / 2 +
        ax * (0.62 * Math.sin(0.83 * t + 0.3) + 0.38 * Math.sin(1.97 * t + 1.7)) +
        ghost.ox * decay,
      y:
        height * 0.42 +
        ay * (0.58 * Math.sin(1.13 * t + 2.1) + 0.42 * Math.sin(0.51 * t + 0.4)) +
        ghost.oy * decay,
    };
  };

  const decide = (time: number): Source => {
    const s = S();
    if (s.disabled || s.reduced) return "none";
    if (followable() && pointer.inside) return "pointer";
    if (!s.autoplay || !seenOnce) return "none";
    if (
      followable() &&
      pointer.seen &&
      time - pointer.leftAt < Math.max(0, finite(s.idleDelay, 1.5))
    )
      return "none";
    return "ghost";
  };

  const switchSource = (next: Source) => {
    const previous = source;
    source = next;
    carry = 0;
    if (next === "none") {
      emitter.on = false;
      return;
    }
    if (next === "pointer") {
      if (previous === "none" || !emitter.on) {
        emitter.x = pointer.x;
        emitter.y = pointer.y;
        emitter.vx = 0;
        emitter.vy = 0;
      }
      emitter.on = true;
      return;
    }
    ghost.clock = 0;
    ghost.ox = 0;
    ghost.oy = 0;
    const home = ghostAt(0);
    const startX = emitter.on ? emitter.x : -40;
    const startY = emitter.on ? emitter.y : home.y;
    ghost.ox = startX - home.x;
    ghost.oy = startY - home.y;
    ghost.nextBurst = 2.6 + random() * 1.2;
    if (!emitter.on) {
      emitter.x = startX;
      emitter.y = startY;
      emitter.vx = 0;
      emitter.vy = 0;
    }
    emitter.on = true;
  };

  const physics = (dt: number, time: number) => {
    const s = S();
    const gravity = 260 * clamp(finite(s.gravity, 1), -2, 4);
    const drag = clamp(finite(s.drag, 1), 0.05, 5) * 0.01;
    const flutter = clamp(finite(s.flutter, 1), 0, 4) * 0.0034;
    const windX = finite(s.wind, 0) * 60;
    const gust = clamp(finite(s.turbulence, 0.5), 0, 4) * 70;
    const settle = s.settle;
    const floor = height - 1;
    const hold = 0.9;
    let alive = 0;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      const age = time - p.born;
      if (age >= p.life || (p.landed >= 0 && time - p.landed > hold + 1.1)) continue;
      if (p.x < -200 || p.x > width + 200 || p.y > height + 80 || p.y < -height * 2) continue;
      pieces[alive++] = p;
      if (p.landed >= 0) {
        p.vx *= Math.exp(-dt * 7);
        p.x += p.vx * dt;
        continue;
      }
      const h = 0.5 * dt;
      const { qw, qx, qy, qz, wx, wy, wz } = p;
      let nw = qw + h * (-wx * qx - wy * qy - wz * qz);
      let nx = qx + h * (wx * qw + wy * qz - wz * qy);
      let ny = qy + h * (wy * qw + wz * qx - wx * qz);
      let nz = qz + h * (wz * qw + wx * qy - wy * qx);
      const inv = 1 / Math.hypot(nw, nx, ny, nz);
      nw *= inv;
      nx *= inv;
      ny *= inv;
      nz *= inv;
      p.qw = nw;
      p.qx = nx;
      p.qy = ny;
      p.qz = nz;
      const normalX = 2 * (nx * nz + nw * ny);
      const normalY = 2 * (ny * nz - nw * nx);
      p.vy += gravity * dt;
      const gx = gust * Math.sin(p.y * 0.0113 + time * 0.83) * Math.cos(p.x * 0.0071 - time * 0.57);
      const gy = gust * 0.35 * Math.cos(p.x * 0.0097 + time * 0.71);
      const airX = windX + gx;
      const airY = gy;
      const rx = p.vx - airX;
      const ry = p.vy - airY;
      const speed = Math.hypot(rx, ry);
      if (speed > 0.001) {
        const hx = rx / speed;
        const hy = ry / speed;
        const d = normalX * hx + normalY * hy;
        const face = Math.abs(d);
        const ease = p.free > 0 ? clamp(age / p.free, 0, 1) : 1;
        const k = drag * (0.45 + 0.55 * face) * (0.12 + 0.88 * ease * ease * (3 - 2 * ease));
        const decay = 1 / (1 + k * speed * dt);
        let ax = 0;
        let ay = 0;
        const px = normalX - d * hx;
        const py = normalY - d * hy;
        const lift = clamp(flutter * speed * speed * d, -2600, 2600);
        ax = -px * lift;
        ay = -py * lift;
        p.vx = airX + rx * decay + ax * dt;
        p.vy = airY + ry * decay + ay * dt;
      }
      const spinDecay = Math.exp(-dt * 0.35);
      p.wx *= spinDecay;
      p.wy *= spinDecay;
      p.wz *= spinDecay;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (settle && p.y >= floor && p.vy > 0) {
        p.y = floor;
        p.vy = 0;
        p.vx *= 0.45;
        p.landed = time;
      }
    }
    pieces.length = alive;
    const limit = Math.round(clamp(finite(s.maxPieces, 1800), 50, 8000));
    if (pieces.length > limit) pieces = pieces.slice(pieces.length - limit);
  };

  const draw = (time: number) => {
    const s = S();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (pieces.length === 0) {
      painted = false;
      return;
    }
    painted = true;
    const shading = clamp(finite(s.shading, 0.5), 0, 1);
    const sheen = clamp(finite(s.sheen, 0.35), 0, 1);
    const opacity = clamp(finite(s.opacity, 1), 0, 1);
    const fade = clamp(finite(s.fade, 0.25), 0.02, 1);
    const minimum = 0.8 / ratio;
    for (const p of pieces) {
      const age = time - p.born;
      let alpha = clamp((p.life - age) / (p.life * fade), 0, 1);
      if (p.landed >= 0) alpha = Math.min(alpha, clamp(1 - (time - p.landed - 0.9) / 1.1, 0, 1));
      alpha *= opacity * clamp(age / 0.06, 0, 1);
      if (alpha <= 0.01) continue;
      const { qw, qx, qy, qz } = p;
      let ux = (1 - 2 * (qy * qy + qz * qz)) * p.w;
      let uy = 2 * (qx * qy + qw * qz) * p.w;
      let vx = 2 * (qx * qy - qw * qz) * p.h;
      let vy = (1 - 2 * (qx * qx + qz * qz)) * p.h;
      const normalX = 2 * (qx * qz + qw * qy);
      const normalY = 2 * (qy * qz - qw * qx);
      const normalZ = 1 - 2 * (qx * qx + qy * qy);
      const area = ux * vy - uy * vx;
      const ul = Math.hypot(ux, uy);
      const vl = Math.hypot(vx, vy);
      if (ul >= vl && ul > 0.0001) {
        const thick = Math.abs(area) / ul;
        if (thick < minimum) {
          const grow = (minimum - thick) * (area >= 0 ? 1 : -1);
          vx += (-uy / ul) * grow;
          vy += (ux / ul) * grow;
        }
      } else if (vl > 0.0001) {
        const thick = Math.abs(area) / vl;
        if (thick < minimum) {
          const grow = (minimum - thick) * (area >= 0 ? 1 : -1);
          ux += (vy / vl) * grow;
          uy += (-vx / vl) * grow;
        }
      }
      const facing = Math.abs(normalZ);
      const bright = (1 - shading * (1 - facing)) * (normalZ < 0 ? 0.88 : 1);
      const lit = Math.max(
        0,
        (normalZ < 0 ? -1 : 1) * (normalX * LIGHT.x + normalY * LIGHT.y + normalZ * LIGHT.z),
      );
      const glint = sheen * Math.pow(lit, 14) * 0.65;
      const base = palette[p.tint] ?? palette[0] ?? { r: 82, g: 39, b: 255 };
      const r = base.r * bright;
      const g = base.g * bright;
      const b = base.b * bright;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${Math.round(r + (255 - r) * glint)},${Math.round(g + (255 - g) * glint)},${Math.round(b + (255 - b) * glint)})`;
      ctx.setTransform(ratio * ux, ratio * uy, ratio * vx, ratio * vy, ratio * p.x, ratio * p.y);
      if (p.shape === 3) {
        ctx.beginPath();
        ctx.arc(0, 0, 0.5, 0, TAU);
        ctx.fill();
      } else if (p.shape === 4) {
        ctx.beginPath();
        ctx.moveTo(0, -0.5);
        ctx.lineTo(0.5, 0.42);
        ctx.lineTo(-0.5, 0.42);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-0.5, -0.5, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  };

  const target = () => {
    if (source === "pointer") return { x: pointer.x, y: pointer.y };
    if (source === "ghost") return ghostAt(ghost.clock);
    return null;
  };

  const schedule = () => {
    if (destroyed || !visible || raf) return;
    raf = view.requestAnimationFrame(frame);
  };

  function frame(stamp: number) {
    raf = 0;
    if (destroyed) return;
    const s = S();
    const dt = last ? clamp((stamp - last) / 1000, 1 / 240, 1 / 24) : 1 / 60;
    last = stamp;
    const time = now();
    const next = decide(time);
    if (next !== source) switchSource(next);
    if (source === "ghost") {
      ghost.clock += dt;
      if (s.burst && ghost.clock >= ghost.nextBurst) {
        ghost.nextBurst = ghost.clock + 4.2 + random() * 1.8;
        queueBurst(emitter.x, emitter.y, -Math.PI / 2 + (random() - 0.5) * 0.5, time);
      }
    }
    const aim = target();
    if (aim && emitter.on) {
      const x0 = emitter.x;
      const y0 = emitter.y;
      const follow = source === "pointer" ? 1 : 1 - Math.exp(-dt * 26);
      emitter.x += (aim.x - emitter.x) * follow;
      emitter.y += (aim.y - emitter.y) * follow;
      const blend = 1 - Math.exp(-dt / 0.05);
      emitter.vx += ((emitter.x - x0) / dt - emitter.vx) * blend;
      emitter.vy += ((emitter.y - y0) / dt - emitter.vy) * blend;
      trail(x0, y0, emitter.x, emitter.y, time);
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      if (shots[i].at <= time) {
        fire(shots[i], time);
        shots.splice(i, 1);
      }
    }
    physics(dt, time);
    if (pieces.length > 0 || painted) draw(time);
    if (source !== "none" || pieces.length > 0 || shots.length > 0) {
      schedule();
      return;
    }
    last = 0;
    const resumeAt = pointer.leftAt + Math.max(0, finite(s.idleDelay, 1.5));
    if (
      s.autoplay &&
      !s.reduced &&
      !s.disabled &&
      seenOnce &&
      pointer.seen &&
      !pointer.inside &&
      resumeAt > time
    ) {
      if (timer) view.clearTimeout(timer);
      timer = view.setTimeout(
        () => {
          timer = 0;
          schedule();
        },
        (resumeAt - time) * 1000 + 20,
      );
    }
  }

  const locate = (clientX: number, clientY: number) => {
    const rect = root.getBoundingClientRect();
    pointer.x = clientX - rect.left;
    pointer.y = clientY - rect.top;
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType === "touch" || !followable()) return;
    locate(event.clientX, event.clientY);
    pointer.inside = true;
    pointer.seen = true;
    schedule();
  };

  const onLeave = (event: PointerEvent) => {
    if (event.pointerType === "touch" || !pointer.inside) return;
    pointer.inside = false;
    pointer.leftAt = now();
    schedule();
  };

  const onDown = (event: PointerEvent) => {
    const s = S();
    if (!s.burst || s.disabled || s.reduced || !s.interactive) return;
    if (event.pointerType === "touch") {
      touch.x = event.clientX;
      touch.y = event.clientY;
      touch.at = now();
      touch.live = true;
      return;
    }
    if (!followable() || event.button !== 0) return;
    locate(event.clientX, event.clientY);
    const lean = clamp(emitter.vx / 2400, -0.45, 0.45);
    queueBurst(pointer.x, pointer.y, -Math.PI / 2 + lean, now());
    schedule();
  };

  const onUp = (event: PointerEvent) => {
    if (event.pointerType !== "touch" || !touch.live) return;
    touch.live = false;
    if (
      Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 10 ||
      now() - touch.at > 0.35
    )
      return;
    const rect = root.getBoundingClientRect();
    queueBurst(event.clientX - rect.left, event.clientY - rect.top, -Math.PI / 2, now());
    schedule();
  };

  const onBlur = () => {
    if (pointer.inside) {
      pointer.inside = false;
      pointer.leftAt = now();
    }
    touch.live = false;
    schedule();
  };

  const onResize = () => {
    layout();
    schedule();
  };

  root.addEventListener("pointermove", onMove, { passive: true });
  root.addEventListener("pointerover", onMove, { passive: true });
  root.addEventListener("pointerleave", onLeave);
  root.addEventListener("pointercancel", onLeave);
  root.addEventListener("pointerdown", onDown, { passive: true });
  view.addEventListener("pointerup", onUp, { passive: true });
  view.addEventListener("blur", onBlur);
  fine.addEventListener("change", onBlur);
  const resizer = new ResizeObserver(onResize);
  resizer.observe(root);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) {
      last = 0;
      layout();
      if (!seenOnce) {
        seenOnce = true;
        const s = S();
        if (s.intro && !s.reduced && !s.disabled) queueCannons(now() + 0.15);
      }
      schedule();
    } else if (raf) {
      view.cancelAnimationFrame(raf);
      raf = 0;
    }
  });
  observer.observe(root);

  layout();
  colours();

  return {
    sync: () => {
      colours();
      layout();
      schedule();
    },
    burst: (x?: number, y?: number, angle?: number) => {
      const bx =
        typeof x === "number" && Number.isFinite(x) ? x : emitter.on ? emitter.x : width / 2;
      const by =
        typeof y === "number" && Number.isFinite(y) ? y : emitter.on ? emitter.y : height / 2;
      const a =
        typeof angle === "number" && Number.isFinite(angle)
          ? (angle * Math.PI) / 180
          : -Math.PI / 2;
      queueBurst(bx, by, a, now());
      schedule();
    },
    cannons: () => {
      queueCannons(now());
      schedule();
    },
    clear: () => {
      pieces = [];
      shots.length = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      painted = false;
      schedule();
    },
    destroy: () => {
      destroyed = true;
      if (raf) view.cancelAnimationFrame(raf);
      if (timer) view.clearTimeout(timer);
      resizer.disconnect();
      observer.disconnect();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerover", onMove);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointercancel", onLeave);
      root.removeEventListener("pointerdown", onDown);
      view.removeEventListener("pointerup", onUp);
      view.removeEventListener("blur", onBlur);
      fine.removeEventListener("change", onBlur);
      canvas.remove();
    },
  };
};

export const CelebrationCursor = forwardRef<CelebrationCursorHandle, CelebrationCursorProps>(
  function CelebrationCursor(
    {
      colors = ["#5227FF", "#FF9FFC", "#B19EEF"],
      shapes = ["rect", "strip", "circle"],
      size = 14,
      sizeVariance = 0.4,
      aspect = 0.55,
      density = 1,
      spread = 1,
      inherit = 0.25,
      gravity = 1,
      drag = 1,
      flutter = 1,
      spin = 1,
      wind = 0,
      turbulence = 0.5,
      life = 6,
      fade = 0.25,
      shading = 0.5,
      sheen = 0.35,
      opacity = 1,
      settle = false,
      burst = true,
      burstCount = 120,
      burstPower = 1,
      burstSpread = 70,
      maxPieces = 1800,
      autoplay = false,
      autoplaySpeed = 1,
      idleDelay = 1.5,
      intro = true,
      interactive = true,
      disabled = false,
      className,
      style,
      children,
    },
    ref,
  ) {
    const rootRef = useRef<HTMLDivElement>(null);
    const controllerRef = useRef<Controller | null>(null);
    const reduced = useSyncExternalStore(subscribeToMotion, readMotion, () => false);

    const settings: Settings = {
      colors,
      shapes,
      size,
      sizeVariance,
      aspect,
      density,
      spread,
      inherit,
      gravity,
      drag,
      flutter,
      spin,
      wind,
      turbulence,
      life,
      fade,
      shading,
      sheen,
      opacity,
      settle,
      burst,
      burstCount,
      burstPower,
      burstSpread,
      maxPieces,
      autoplay,
      autoplaySpeed,
      idleDelay,
      intro,
      interactive,
      disabled,
      reduced,
    };
    const settingsRef = useRef(settings);

    useEffect(() => {
      settingsRef.current = settings;
      controllerRef.current?.sync();
    });

    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      const controller = createCelebration(root, settingsRef);
      controllerRef.current = controller;
      return () => {
        controller?.destroy();
        controllerRef.current = null;
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        burst: (x?: number, y?: number, angle?: number) =>
          controllerRef.current?.burst(x, y, angle),
        cannons: () => controllerRef.current?.cannons(),
        clear: () => controllerRef.current?.clear(),
      }),
      [],
    );

    return (
      <div
        ref={rootRef}
        className={cn("relative isolate h-full min-h-[240px] w-full overflow-hidden", className)}
        style={style}
      >
        {children && <div className="relative z-10 h-full w-full">{children}</div>}
      </div>
    );
  },
);

CelebrationCursor.displayName = "CelebrationCursor";

export default CelebrationCursor;
