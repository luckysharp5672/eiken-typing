/** 粒・波紋・画面の光。打鍵の処理からは予約だけ受け取り、描画ループでまとめて描く */
import type { GameSettings } from '../types';

export const COLORS = { cyan: '#22e6ff', mag: '#ff3bd4', gold: '#ffd84a', red: '#ff5470' };
const POWER = { low: 0.3, normal: 1, high: 2 };
const MAX_PARTICLES = 700;

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string }
interface Ring { x: number; y: number; r: number; speed: number; life: number; max: number; color: string }
interface Popup { x: number; y: number; text: string; life: number; color: string }

export class Fx {
  private c: CanvasRenderingContext2D;
  private jobs: (() => void)[] = [];
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private popups: Popup[] = [];
  private flashAlpha = 0;
  private flashColor = '';
  private dirty = false;
  power = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!;
    this.resize();
  }

  setIntensity(v: GameSettings['effectIntensity']): void {
    this.power = POWER[v];
  }

  resize(): void {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = innerWidth * d;
    this.canvas.height = innerHeight * d;
    this.c.setTransform(d, 0, 0, d, 0, 0);
  }

  /** 要素の真ん中から粒と波紋を出す */
  burst(el: Element | null, color: string, count: number, speed = 260): void {
    this.jobs.push(() => {
      const p = center(el);
      if (!p) return;
      const n = Math.min(Math.round(count * this.power), MAX_PARTICLES - this.particles.length);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.3 + Math.random() * 0.7);
        const max = 0.35 + Math.random() * 0.4;
        this.particles.push({ ...p, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: max, max, size: 2 + Math.random() * 3, color });
      }
      this.rings.push({ ...p, r: 12, speed: speed * 0.9, life: 0.35, max: 0.35, color });
    });
  }

  popup(el: Element | null, text: string, color: string): void {
    this.jobs.push(() => {
      const p = center(el);
      if (p) this.popups.push({ x: p.x, y: p.y - 44, text, life: 0.8, color });
    });
  }

  /** 目に負担をかけないよう、光はごく薄くする */
  flash(color: string, alpha = 0.1): void {
    this.flashColor = color;
    this.flashAlpha = Math.min(0.14, alpha * this.power);
  }

  frame(dt: number): void {
    for (const j of this.jobs) j();
    this.jobs = [];
    const busy = this.particles.length + this.rings.length + this.popups.length > 0 || this.flashAlpha > 0.003;
    if (!busy && !this.dirty) return;
    this.dirty = busy;

    const c = this.c;
    c.clearRect(0, 0, innerWidth, innerHeight);
    if (this.flashAlpha > 0.003) {
      c.globalAlpha = this.flashAlpha;
      c.fillStyle = this.flashColor;
      c.fillRect(0, 0, innerWidth, innerHeight);
      this.flashAlpha *= Math.exp(-dt * 7);
    }
    c.globalCompositeOperation = 'lighter';
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      c.globalAlpha = p.life / p.max;
      c.fillStyle = p.color;
      c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    this.rings = this.rings.filter((r) => (r.life -= dt) > 0);
    c.lineWidth = 2;
    for (const r of this.rings) {
      r.r += r.speed * dt;
      c.globalAlpha = (r.life / r.max) * 0.7;
      c.strokeStyle = r.color;
      c.beginPath();
      c.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
    this.popups = this.popups.filter((p) => (p.life -= dt) > 0);
    c.font = '700 20px Orbitron, sans-serif';
    c.textAlign = 'center';
    for (const p of this.popups) {
      p.y -= 40 * dt;
      c.globalAlpha = Math.min(1, p.life * 2);
      c.fillStyle = p.color;
      c.fillText(p.text, p.x, p.y);
    }
    c.globalAlpha = 1;
  }
}

function center(el: Element | null): { x: number; y: number } | null {
  if (!el?.isConnected) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** 拍のレーン。線に重なった瞬間に打つと PERFECT */
export function drawLane(canvas: HTMLCanvasElement, phase: number, beat: number, active: boolean): void {
  const c = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  const lineX = 160;
  const gap = 170;
  c.clearRect(0, 0, w, h);
  c.globalAlpha = active ? 1 : 0.35;
  c.strokeStyle = 'rgba(163,173,216,.5)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(0, h / 2);
  c.lineTo(w, h / 2);
  c.stroke();
  for (let k = 0; k < 7; k++) {
    const x = lineX + (k - phase) * gap;
    c.save();
    c.globalAlpha *= k === 0 ? 1 - phase : 1;
    c.translate(x, h / 2);
    c.rotate(Math.PI / 4);
    c.fillStyle = (k + beat) % 2 ? COLORS.mag : COLORS.cyan;
    c.fillRect(-13, -13, 26, 26);
    c.restore();
  }
  c.fillStyle = '#fff';
  c.fillRect(lineX - 3, 0, 6, h);
  c.globalAlpha = 1;
}
