import type { GameMode, GameSettings, KeyLog, WordOutcome, WordProgress, WordResult } from '../types';

const KEYS = {
  settings: 'eiken-typing/settings',
  progress: 'eiken-typing/progress',
  sessions: 'eiken-typing/sessions',
  best: 'eiken-typing/best',
};
const MAX_SESSIONS = 20;
const MAX_PRIORITY = 10;

/** 早期回答で下がり、それ以外で上がる */
const PRIORITY_DELTA: Record<WordOutcome, number> = {
  EARLY_CLEAR: -2,
  CLEAR: 1,
  SKIPPED: 2,
  TIMEOUT: 3,
  MISSED: 3,
};

export const DEFAULT_SETTINGS: GameSettings = {
  subject: 'english',
  countdownSec: 10,
  eikenLevel: '5',
  chemCourse: 'el1',
  phraseCourse: 'yj1',
  placeCourse: 'jp1',
  questionCount: 30,
  soundEnabled: true,
  volume: 60,
  keyVolume: 50,
  effectIntensity: 'normal',
  showLengthHint: true,
  showFirstLetter: false,
};

export interface SessionLog {
  playedAt: string;
  mode: GameMode;
  score: number;
  keys: KeyLog[];
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('記録を保存できませんでした', e);
  }
}

export const loadSettings = (): GameSettings => ({ ...DEFAULT_SETTINGS, ...load<Partial<GameSettings>>(KEYS.settings, {}) });
export const saveSettings = (s: GameSettings): void => save(KEYS.settings, s);
export const loadProgress = (): Record<string, WordProgress> => load(KEYS.progress, {});

export function applyResult(prev: WordProgress | undefined, r: WordResult, at: string): WordProgress {
  const p: WordProgress = prev
    ? { ...prev }
    : {
        wordId: r.item.id,
        attempts: 0,
        earlyClears: 0,
        revealedClears: 0,
        misses: 0,
        skips: 0,
        avgLatencyMs: 0,
        lastOutcome: r.outcome,
        lastPlayedAt: at,
        reviewPriority: 0,
      };
  p.attempts++;
  if (r.outcome === 'EARLY_CLEAR') p.earlyClears++;
  else if (r.outcome === 'CLEAR') p.revealedClears++;
  else if (r.outcome === 'SKIPPED') p.skips++;
  else p.misses++;
  // 平均は完答した回だけで取る
  if (r.outcome === 'EARLY_CLEAR' || r.outcome === 'CLEAR') {
    const n = p.earlyClears + p.revealedClears;
    p.avgLatencyMs = Math.round(p.avgLatencyMs + (r.latencyMs - p.avgLatencyMs) / n);
  }
  p.lastOutcome = r.outcome;
  p.lastPlayedAt = at;
  p.reviewPriority = Math.min(MAX_PRIORITY, Math.max(0, p.reviewPriority + PRIORITY_DELTA[r.outcome]));
  return p;
}

/** 1語決着するごとに呼ぶ。途中でやめても、そこまでの記録が残る */
export function recordResult(r: WordResult): void {
  const all = loadProgress();
  all[r.item.id] = applyResult(all[r.item.id], r, new Date().toISOString());
  save(KEYS.progress, all);
}

export function saveSession(log: SessionLog): void {
  if (!log.keys.length) return;
  save(KEYS.sessions, [...load<SessionLog[]>(KEYS.sessions, []), log].slice(-MAX_SESSIONS));
}

export function getBest(id: string): number {
  return load<Record<string, number>>(KEYS.best, {})[id] ?? 0;
}

/** 更新したら true */
export function submitBest(id: string, score: number): boolean {
  const all = load<Record<string, number>>(KEYS.best, {});
  if (score <= (all[id] ?? 0)) return false;
  save(KEYS.best, { ...all, [id]: score });
  return true;
}

export function clearRecords(): void {
  for (const k of [KEYS.progress, KEYS.sessions, KEYS.best]) localStorage.removeItem(k);
}
