import { spell } from '../engine/romaji';
import { subjectOf } from '../subjects';
import type { Level, Subject, WordItem } from '../types';

// words/<級>.json は data/*.tsv から作る（npm run words）
const files = import.meta.glob<WordItem[]>('./words/*.json', { eager: true, import: 'default' });

/** 打つ1文字ごとに足す考える時間と、誤り1回を足す文字数 */
const MS_PER_KEY = 350;
const KEYS_PER_MISS = 5;

const WORDS: WordItem[] = Object.values(files)
  .flat()
  .map((w) => {
    if (!w.kana) return w;
    const word = spell(w.kana)!;
    return { ...w, word, extraMs: word.length * MS_PER_KEY, extraMisses: Math.floor(word.length / KEYS_PER_MISS) };
  });
export const wordsOf = (level: Level): WordItem[] => WORDS.filter((w) => w.level === level);
export const wordsOfSubject = (s: Subject): WordItem[] => WORDS.filter((w) => subjectOf(w.level) === s);
