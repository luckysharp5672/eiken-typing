/**
 * 進行・判定・得点。画面にも実時間にも依存しない（時刻は外から渡す）。
 *
 *   idle → blind ─完答→ EARLY_CLEAR ┐
 *            │Tab / 時間切れ         ├→ outcome（答えを見せる）→ 次の blind … → finished
 *            ▼                       │
 *         revealed ─完答→ CLEAR ─────┤
 *   blind / revealed どちらでも:     │
 *     Space → SKIPPED、誤打の蓄積 → MISSED、時間・ライフ切れ → TIMEOUT
 */
import type { GameSettings, KeyLog, WordItem, WordOutcome, WordResult } from '../types';
import type { ModeConfig } from './modes';
import { spell } from './romaji';

export type Phase = 'idle' | 'blind' | 'revealed' | 'outcome' | 'finished';
export type Judge = 'PERFECT' | 'GREAT' | null;
export type EndReason = 'complete' | 'timeup' | 'gameover';

export type EngineEvent =
  | { type: 'word'; item: WordItem }
  | { type: 'hit'; index: number; judge: Judge; points: number }
  | { type: 'miss'; key: string }
  | { type: 'reveal'; byPlayer: boolean }
  | { type: 'outcome'; result: WordResult; multiplier: number }
  | { type: 'life'; lives: number; delta: number }
  | { type: 'stage'; stage: number }
  | { type: 'beat' }
  | { type: 'finish'; reason: EndReason };

export const FAIL_OUTCOMES: WordOutcome[] = ['TIMEOUT', 'MISSED', 'SKIPPED'];
const KEY_POINTS = 10;
const LETTER_POINTS = 20;
const OUTCOME_MS = { clear: 800, fail: 2200 };

export class TypingEngine {
  phase: Phase = 'idle';
  score = 0;
  combo = 0;
  maxCombo = 0;
  lives: number | null;
  gauge: number;
  stage = 1;
  typed = 0;
  /** いま打っている語の綴り。かなの語は、打ち方に合わせて書き換わる */
  answer = '';
  missesInWord = 0;
  /** 経過時間。ポーズ中と、答えを見せている間は全体時計を進めない */
  totalLeftMs: number | null = null;
  phaseMs = 0;
  phaseLimitMs = 0;
  results: WordResult[] = [];
  keyLog: KeyLog[] = [];
  paused = false;

  private queue: WordItem[];
  private requeued = new Map<string, number>();
  private pos = -1;
  private wordMs = 0;
  private wordPoints = 0;
  private beatMs = 0;
  private last = 0;
  private endAfterOutcome: EndReason | null = null;

  constructor(
    readonly mode: ModeConfig,
    readonly settings: GameSettings,
    words: WordItem[],
    private emit: (e: EngineEvent) => void = () => {},
  ) {
    this.queue = [...words];
    this.lives = mode.lives;
    this.gauge = mode.rhythm?.gaugeStart ?? 0;
    if (mode.totalMs) this.totalLeftMs = mode.totalMs(words.length, settings.countdownSec) + words.reduce((n, w) => n + (w.extraMs ?? 0), 0);
  }

  get item(): WordItem | null {
    return this.queue[this.pos] ?? null;
  }
  get index(): number {
    return this.pos;
  }
  get total(): number {
    return this.queue.length;
  }
  get playing(): boolean {
    return this.phase === 'blind' || this.phase === 'revealed';
  }
  get comboMultiplier(): number {
    return 1 + Math.min(this.combo, 100) / 100;
  }
  /** いま完答したときの倍率。早期 2.0〜3.0、開示後 1.0〜1.5 */
  get phaseMultiplier(): number {
    const left = this.phaseLimitMs ? Math.max(0, 1 - this.phaseMs / this.phaseLimitMs) : 0;
    return this.phase === 'blind' ? 2 + left : 1 + left * 0.5;
  }
  /** 打つべき拍（8分音符）の間隔 */
  get beatIntervalMs(): number {
    const r = this.mode.rhythm;
    return r ? 30000 / (r.bpm + r.bpmPerStage * (this.stage - 1)) : 0;
  }
  /** 直前の拍からの進み 0〜1 */
  get beatPhase(): number {
    return this.beatIntervalMs ? this.beatMs / this.beatIntervalMs : 0;
  }

  start(now: number): void {
    this.last = now;
    this.nextWord();
  }

  pause(): void {
    this.paused = true;
  }

  resume(now: number): void {
    this.paused = false;
    this.last = now;
  }

  /** 時計を now まで進める。描画ループと、打鍵の直前の両方から呼ぶ */
  advance(now: number): void {
    let dt = Math.max(0, now - this.last);
    this.last = now;
    if (this.paused) return;
    // フェーズの境目をまたぐときは、境目で区切って進める
    while (dt > 0 && this.phase !== 'idle' && this.phase !== 'finished') {
      let step = Math.min(dt, Math.max(0, this.phaseLimitMs - this.phaseMs));
      if (this.playing && this.totalLeftMs !== null) step = Math.min(step, this.totalLeftMs);
      dt -= step;
      this.step(step);
    }
  }

  private step(dt: number): void {
    this.phaseMs += dt;
    if (this.phase === 'outcome') {
      if (this.phaseMs >= this.phaseLimitMs) {
        if (this.endAfterOutcome) this.finish(this.endAfterOutcome);
        else this.nextWord();
      }
      return;
    }

    this.wordMs += dt;
    const r = this.mode.rhythm;
    if (r) {
      this.beatMs += dt;
      while (this.beatMs >= this.beatIntervalMs) {
        this.beatMs -= this.beatIntervalMs;
        this.emit({ type: 'beat' });
      }
      if (this.phase === 'revealed') {
        this.addGauge((-r.gaugeDrainPerSec * dt) / 1000);
        if (!this.playing) return;
      }
    }

    if (this.totalLeftMs !== null) {
      this.totalLeftMs -= dt;
      if (this.totalLeftMs <= 0) {
        this.totalLeftMs = 0;
        this.endAfterOutcome = 'timeup';
        this.settle('TIMEOUT');
        return;
      }
    }

    if (this.phaseMs >= this.phaseLimitMs) {
      if (this.phase === 'blind') this.toRevealed(false);
      else this.settle('TIMEOUT');
    }
  }

  /** 1文字の入力。正誤を返す（受け付けない場面では null） */
  type(key: string, now: number): boolean | null {
    this.advance(now);
    const item = this.item;
    if (this.paused || !this.playing || !item) return null;

    const want = this.answer[this.typed];
    let ok = item.caseSensitive ? key === want : key.toLowerCase() === want.toLowerCase();
    if (!ok && item.kana) {
      const other = spell(item.kana, this.answer.slice(0, this.typed) + key.toLowerCase());
      if (other) {
        this.answer = other;
        ok = true;
      }
    }
    this.keyLog.push({ wordId: item.id, t: Math.round(this.wordMs), key, ok });

    if (!ok) {
      this.combo = 0;
      this.missesInWord++;
      this.emit({ type: 'miss', key });
      if (this.mode.rhythm) this.addGauge(this.mode.rhythm.gaugeMiss);
      if (this.playing && this.missesInWord >= this.mode.missLimit + (item.extraMisses ?? 0)) this.settle('MISSED');
      return false;
    }

    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const judge = this.judgeBeat();
    const bonus = judge === 'PERFECT' ? 2 : judge === 'GREAT' ? 1.5 : 1;
    const points = Math.round(KEY_POINTS * bonus * this.comboMultiplier);
    this.score += points;
    this.wordPoints += points;
    const index = this.typed++;
    this.emit({ type: 'hit', index, judge, points });
    const r = this.mode.rhythm;
    if (r && judge) this.addGauge(judge === 'PERFECT' ? r.gaugePerfect : r.gaugeGreat);
    if (this.typed >= this.answer.length) this.settle(this.phase === 'blind' ? 'EARLY_CLEAR' : 'CLEAR');
    return true;
  }

  /** Tab */
  reveal(now: number): void {
    this.advance(now);
    if (!this.paused && this.phase === 'blind') this.toRevealed(true);
  }

  /** Space */
  skip(now: number): void {
    this.advance(now);
    if (!this.paused && this.playing) this.settle('SKIPPED');
  }

  private judgeBeat(): Judge {
    const r = this.mode.rhythm;
    if (!r) return null;
    const off = Math.min(this.beatMs, this.beatIntervalMs - this.beatMs);
    return off <= r.perfectMs ? 'PERFECT' : off <= r.greatMs ? 'GREAT' : null;
  }

  private addGauge(d: number): void {
    const r = this.mode.rhythm;
    if (!r) return;
    this.gauge = Math.min(100, this.gauge + d);
    if (this.gauge >= 100 && this.lives !== null && this.lives < (this.mode.lives ?? 0)) {
      this.gauge = r.gaugeStart;
      this.changeLife(1);
    } else if (this.gauge <= 0) {
      this.gauge = r.gaugeStart;
      this.changeLife(-1);
      if (this.lives === 0) this.settle('TIMEOUT');
    }
  }

  private changeLife(delta: number): void {
    if (this.lives === null) return;
    this.lives = Math.max(0, this.lives + delta);
    this.emit({ type: 'life', lives: this.lives, delta });
    if (this.lives === 0) this.endAfterOutcome = 'gameover';
  }

  private nextWord(): void {
    if (this.pos + 1 >= this.queue.length) return this.finish('complete');
    this.pos++;
    const r = this.mode.rhythm;
    let countdown = this.settings.countdownSec * 1000 + (this.queue[this.pos].extraMs ?? 0);
    if (r) {
      const stage = Math.floor(this.pos / r.stageWords) + 1;
      if (stage !== this.stage) {
        this.stage = stage;
        this.beatMs = 0;
        this.emit({ type: 'stage', stage });
      }
      countdown *= r.countdownPerStage ** (stage - 1);
    }
    this.typed = 0;
    this.answer = this.queue[this.pos].word;
    this.missesInWord = 0;
    this.wordMs = 0;
    this.wordPoints = 0;
    this.setPhase('blind', countdown);
    this.emit({ type: 'word', item: this.queue[this.pos] });
  }

  private toRevealed(byPlayer: boolean): void {
    this.setPhase('revealed', 4000 + this.answer.length * 500);
    this.emit({ type: 'reveal', byPlayer });
  }

  private setPhase(phase: Phase, limitMs: number): void {
    this.phase = phase;
    this.phaseMs = 0;
    this.phaseLimitMs = limitMs;
  }

  private settle(outcome: WordOutcome): void {
    // ライフ切れと誤打の上限が同時に来ても、決着は1回だけ
    if (!this.playing) return;
    const item = this.queue[this.pos];
    const cleared = outcome === 'EARLY_CLEAR' || outcome === 'CLEAR';
    const multiplier = cleared ? this.phaseMultiplier : 0;
    if (cleared) {
      const bonus = Math.round(item.word.length * LETTER_POINTS * multiplier * this.comboMultiplier);
      this.score += bonus;
      this.wordPoints += bonus;
    } else {
      // 途中まで打った分も取り消す（スキップは0点、連打での稼ぎも防ぐ）
      this.score -= this.wordPoints;
      this.wordPoints = 0;
      if (outcome !== 'SKIPPED') this.combo = 0;
    }
    const result: WordResult = {
      item,
      outcome,
      latencyMs: Math.round(this.wordMs),
      missKeys: this.missesInWord,
      points: this.wordPoints,
    };
    this.results.push(result);
    this.setPhase('outcome', cleared ? OUTCOME_MS.clear : OUTCOME_MS.fail);

    const again = this.requeued.get(item.id) ?? 0;
    if (outcome !== 'EARLY_CLEAR' && again < this.mode.requeue) {
      this.requeued.set(item.id, again + 1);
      this.queue.push(item);
    }
    this.emit({ type: 'outcome', result, multiplier });
    if (this.lives !== null && this.lives > 0 && (outcome === 'TIMEOUT' || outcome === 'MISSED')) this.changeLife(-1);
  }

  private finish(reason: EndReason): void {
    this.phase = 'finished';
    this.emit({ type: 'finish', reason });
  }
}
