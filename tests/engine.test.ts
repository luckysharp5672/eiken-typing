import { describe, expect, it } from 'vitest';
import { TypingEngine, type EngineEvent } from '../src/engine/TypingEngine';
import { MODES } from '../src/engine/modes';
import { pickReview, splitExample, weakWords } from '../src/engine/picker';
import { applyResult, DEFAULT_SETTINGS } from '../src/store/progress';
import type { GameMode, WordItem, WordOutcome, WordResult } from '../src/types';

const w = (word: string, caseSensitive = false): WordItem => ({
  id: `5-${word}`, word, pos: '名', meaningJa: 'x', exampleEn: `A ${word}.`, exampleJa: 'x', level: '5', caseSensitive,
});

function game(mode: GameMode, words: WordItem[]) {
  const events: EngineEvent[] = [];
  const e = new TypingEngine(MODES[mode], DEFAULT_SETTINGS, words, (ev) => events.push(ev));
  e.start(0);
  const typeAll = (s: string, at: number) => [...s].forEach((c) => e.type(c, at));
  return { e, events, typeAll, outcomes: () => e.results.map((r) => r.outcome) };
}

describe('1語の進行', () => {
  it('カウントダウン中に打ち切ると EARLY_CLEAR、残り時間で倍率が決まる', () => {
    const { e, events, typeAll, outcomes } = game('arcade', [w('cat')]);
    typeAll('cat', 5000);
    expect(outcomes()).toEqual(['EARLY_CLEAR']);
    const o = events.find((x) => x.type === 'outcome');
    expect(o?.type === 'outcome' && o.multiplier).toBeCloseTo(2.5);
    e.advance(5900);
    expect(e.phase).toBe('finished');
  });

  it('Tab で開示すると早期ボーナスは消え、CLEAR になる', () => {
    const { e, events, typeAll, outcomes } = game('arcade', [w('cat')]);
    e.type('c', 100);
    e.reveal(200);
    expect(e.phase).toBe('revealed');
    expect(e.typed).toBe(1);
    typeAll('at', 300);
    expect(outcomes()).toEqual(['CLEAR']);
    const o = events.find((x) => x.type === 'outcome');
    expect(o?.type === 'outcome' && o.multiplier).toBeLessThanOrEqual(1.5);
  });

  it('10秒で自動開示し、開示後も時間が切れると TIMEOUT', () => {
    const { e, outcomes } = game('review', [w('cat')]);
    e.advance(9999);
    expect(e.phase).toBe('blind');
    e.advance(10000);
    expect(e.phase).toBe('revealed');
    e.advance(15500);
    expect(outcomes()).toEqual(['TIMEOUT']);
  });

  it('開示の瞬間より後の打鍵は、描画が遅れていても CLEAR 扱い', () => {
    const { typeAll, outcomes } = game('review', [w('cat')]);
    typeAll('cat', 10050);
    expect(outcomes()).toEqual(['CLEAR']);
  });

  it('スキップは0点・コンボ維持、途中の得点も残らない', () => {
    const { e, typeAll, outcomes } = game('arcade', [w('cat'), w('dog')]);
    typeAll('cat', 1000);
    e.advance(1900);
    const before = e.score;
    e.type('d', 2000);
    e.skip(2100);
    expect(outcomes()).toEqual(['EARLY_CLEAR', 'SKIPPED']);
    expect(e.score).toBe(before);
    expect(e.combo).toBe(4);
  });

  it('5回まちがえると MISSED、コンボは切れる', () => {
    const { e, typeAll, outcomes } = game('arcade', [w('cat')]);
    e.type('c', 10);
    typeAll('zzzzz', 20);
    expect(outcomes()).toEqual(['MISSED']);
    expect(e.combo).toBe(0);
    expect(e.score).toBe(0);
  });

  it('大文字小文字は吸収し、固有名詞だけ厳密にする', () => {
    const { e } = game('arcade', [w('cat')]);
    expect(e.type('C', 1)).toBe(true);
    const s = game('arcade', [w('Sunday', true)]).e;
    expect(s.type('s', 1)).toBe(false);
    expect(s.type('S', 2)).toBe(true);
  });

  it('答えを見せている間の打鍵は次の語に影響しない', () => {
    const { e, typeAll } = game('arcade', [w('cat'), w('dog')]);
    typeAll('cat', 100);
    expect(e.type('x', 200)).toBeNull();
    e.advance(1000);
    expect(e.missesInWord).toBe(0);
  });

  it('ポーズ中は時間が進まない', () => {
    const { e } = game('arcade', [w('cat')]);
    e.advance(3000);
    e.pause();
    e.advance(60000);
    e.resume(100000);
    e.advance(101000);
    expect(e.phase).toBe('blind');
    expect(e.phaseMs).toBe(4000);
  });
});

describe('モード', () => {
  it('Arcade は全体の制限時間で終わり、出題中の語は TIMEOUT', () => {
    const { e, events, outcomes } = game('arcade', [w('cat')]); // 1語 → 8秒
    e.advance(8000);
    expect(outcomes()).toEqual(['TIMEOUT']);
    e.advance(11000);
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'timeup' });
  });

  it('Survival は MISSED でライフが減り、0で終わる', () => {
    const { e, events } = game('survival', 'abcdefgh'.split('').map((c) => w(c + 'at')));
    let t = 0;
    for (let i = 0; i < 20 && e.phase !== 'finished'; i++) {
      for (let k = 0; k < 5; k++) e.type('9', t);
      t += 2300;
      e.advance(t);
    }
    expect(e.lives).toBe(0);
    expect(events.at(-1)).toEqual({ type: 'finish', reason: 'gameover' });
    // 1語につき結果は1つ
    expect(new Set(e.results.map((r) => r.item.id)).size).toBe(e.results.length);
  });

  it('Survival は拍に合わせると PERFECT になる', () => {
    const { e, events } = game('survival', [w('cat')]);
    e.type('c', 600); // 100BPM の8分 = 300ms ごと
    e.type('a', 970);
    e.type('t', 1350);
    expect(events.flatMap((x) => (x.type === 'hit' ? [x.judge] : []))).toEqual(['PERFECT', 'GREAT', null]);
  });

  it('Survival は10語ごとにステージが上がり、考える時間が縮む', () => {
    const { e } = game('survival', Array.from({ length: 11 }, (_, i) => w('a' + 'bcdefghijkl'[i])));
    let t = 0;
    for (let i = 0; i < 10; i++) {
      [...e.item!.word].forEach((c) => e.type(c, t));
      t += 800;
      e.advance(t);
    }
    expect(e.stage).toBe(2);
    expect(e.phaseLimitMs).toBeCloseTo(9000);
  });

  it('Review は早期回答できなかった語を最後に1回だけ出し直す', () => {
    const { e, typeAll, outcomes } = game('review', [w('cat'), w('dog')]);
    e.skip(0);
    e.advance(2200);
    typeAll('dog', 2300);
    e.advance(3100);
    expect(e.item?.word).toBe('cat');
    e.skip(3200);
    e.advance(5400);
    expect(e.phase).toBe('finished');
    expect(outcomes()).toEqual(['SKIPPED', 'EARLY_CLEAR', 'SKIPPED']);
  });
});

describe('記録と復習', () => {
  const res = (item: WordItem, outcome: WordOutcome, latencyMs = 1000): WordResult => ({ item, outcome, latencyMs, missKeys: 0, points: 0 });

  it('早期回答以外は復習の対象になり、早期回答で外れる', () => {
    for (const o of ['CLEAR', 'TIMEOUT', 'MISSED', 'SKIPPED'] as WordOutcome[]) {
      expect(applyResult(undefined, res(w('cat'), o), '').reviewPriority).toBeGreaterThan(0);
    }
    const p = applyResult(applyResult(undefined, res(w('cat'), 'SKIPPED'), ''), res(w('cat'), 'EARLY_CLEAR'), '');
    expect(p.reviewPriority).toBe(0);
    expect(p.attempts).toBe(2);
  });

  it('平均時間は完答した回だけで取る', () => {
    let p = applyResult(undefined, res(w('cat'), 'CLEAR', 1000), '');
    p = applyResult(p, res(w('cat'), 'TIMEOUT', 99999), '');
    p = applyResult(p, res(w('cat'), 'EARLY_CLEAR', 2000), '');
    expect(p.avgLatencyMs).toBe(1500);
  });

  it('優先度の高い語から選ぶ', () => {
    const [a, b, c] = [w('aa'), w('bb'), w('cc')];
    const prog = {
      [a.id]: applyResult(undefined, res(a, 'CLEAR'), ''),
      [b.id]: applyResult(undefined, res(b, 'MISSED'), ''),
      [c.id]: applyResult(undefined, res(c, 'EARLY_CLEAR'), ''),
    };
    expect(pickReview([a, b, c], prog, 1)).toEqual([b]);
    expect(pickReview([a, b, c], prog, 9)).toHaveLength(2);
  });

  it('今回の苦手は、出し直しで早期回答できた語を含まない', () => {
    const [a, b] = [w('aa'), w('bb')];
    expect(weakWords([res(a, 'SKIPPED'), res(b, 'CLEAR'), res(a, 'EARLY_CLEAR')])).toEqual([b]);
  });

  it('例文の見出し語を取り出せる', () => {
    expect(splitExample('Open your book.', 'open')).toEqual(['', 'Open', ' your book.']);
  });
});
