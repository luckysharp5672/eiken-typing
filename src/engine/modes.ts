import type { GameMode } from '../types';

/** モードの違いはすべてここの数値で表す。エンジンはモード名で分岐しない */
export interface ModeConfig {
  id: GameMode;
  title: string;
  lead: string;
  /** 全体の制限時間（ミリ秒）。null なら制限なし */
  totalMs: ((questions: number, countdownSec: number) => number) | null;
  /** null ならライフなし */
  lives: number | null;
  rhythm: RhythmConfig | null;
  /** 早期回答できなかった単語を、最後にもう一度出す回数 */
  requeue: number;
  /** 1語でこの回数まちがえると MISSED */
  missLimit: number;
}

export interface RhythmConfig {
  bpm: number;
  bpmPerStage: number;
  /** この語数ごとにステージが上がる */
  stageWords: number;
  /** 1ステージごとに考える時間へ掛ける倍率 */
  countdownPerStage: number;
  perfectMs: number;
  greatMs: number;
  gaugeStart: number;
  gaugePerfect: number;
  gaugeGreat: number;
  gaugeMiss: number;
  /** 答えが出ているあいだ、毎秒減る量（考えている間は減らさない） */
  gaugeDrainPerSec: number;
}

export const MODES: Record<GameMode, ModeConfig> = {
  arcade: {
    id: 'arcade',
    title: 'ARCADE',
    lead: '制限時間の中でスコアを伸ばす',
    totalMs: (n, cd) => Math.round(n * (cd * 0.6 + 2) * 1000),
    lives: null,
    rhythm: null,
    requeue: 0,
    missLimit: 5,
  },
  survival: {
    id: 'survival',
    title: 'SURVIVAL / RHYTHM',
    lead: 'ライフ5。菱形が線に重なる瞬間に打つとゲージが回復',
    totalMs: null,
    lives: 5,
    rhythm: {
      bpm: 100,
      bpmPerStage: 10,
      stageWords: 10,
      countdownPerStage: 0.9,
      perfectMs: 45,
      greatMs: 90,
      gaugeStart: 50,
      gaugePerfect: 4,
      gaugeGreat: 2,
      gaugeMiss: -12,
      gaugeDrainPerSec: 4,
    },
    requeue: 0,
    missLimit: 5,
  },
  review: {
    id: 'review',
    title: 'REVIEW SPRINT',
    lead: '苦手なものを、答えを見る前に打ち切る',
    totalMs: null,
    lives: null,
    rhythm: null,
    requeue: 1,
    missLimit: 5,
  },
};
