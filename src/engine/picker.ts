import type { WordItem, WordProgress, WordResult } from '../types';

export function shuffle<T>(list: T[], rand: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickRandom(words: WordItem[], count: number, rand?: () => number): WordItem[] {
  return shuffle(words, rand).slice(0, count);
}

/** 復習の対象を優先度の高い順に取り、出す順だけ混ぜる */
export function pickReview(
  words: WordItem[],
  progress: Record<string, WordProgress>,
  count: number,
  rand?: () => number,
): WordItem[] {
  const weak = shuffle(words, rand)
    .filter((w) => (progress[w.id]?.reviewPriority ?? 0) > 0)
    .sort((a, b) => progress[b.id].reviewPriority - progress[a.id].reviewPriority);
  return shuffle(weak.slice(0, count), rand);
}

/** 今回の結果のうち、最後の挑戦が早期回答でなかった単語 */
export function weakWords(results: WordResult[]): WordItem[] {
  const last = new Map<string, WordResult>();
  for (const r of results) last.set(r.item.id, r);
  return [...last.values()].filter((r) => r.outcome !== 'EARLY_CLEAR').map((r) => r.item);
}

/** 例文の見出し語を伏せる。文字数を見せないときは長さも固定にする */
export function splitExample(sentence: string, word: string): [string, string, string] {
  if (!sentence) return ['', '', ''];
  const m = new RegExp(`\\b${word}\\b`, 'i').exec(sentence);
  if (!m) return [sentence, '', ''];
  return [sentence.slice(0, m.index), m[0], sentence.slice(m.index + m[0].length)];
}
