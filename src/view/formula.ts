import { subjectOf } from '../subjects';
import type { WordItem } from '../types';

/** i 文字目を下付き・上付きのどちらで見せるか */
export function scriptOf(item: WordItem, i: number): 'sub' | 'sup' | '' {
  if (subjectOf(item.level) !== 'chemistry') return '';
  if (item.chargeFrom !== undefined && i >= item.chargeFrom) return 'sup';
  return /\d/.test(item.word[i]) ? 'sub' : '';
}

/** 答えの1行表示（リザルト用） */
export function formatAnswer(item: WordItem): Node[] {
  if (item.display) return [document.createTextNode(item.display)];
  return [...item.word].map((ch, i) => {
    const s = scriptOf(item, i);
    if (!s) return document.createTextNode(ch);
    const el = document.createElement(s);
    el.textContent = ch;
    return el;
  });
}
