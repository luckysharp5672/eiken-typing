import { describe, expect, it } from 'vitest';
import { wordsOf, wordsOfSubject } from '../src/data/words';
import { MODES } from '../src/engine/modes';
import { spell } from '../src/engine/romaji';
import { TypingEngine } from '../src/engine/TypingEngine';
import { DEFAULT_SETTINGS } from '../src/store/progress';
import { SUBJECTS } from '../src/subjects';

function play(display: string, keys: string) {
  const item = [...wordsOfSubject('phrase'), ...wordsOfSubject('place')].find((w) => w.display === display)!;
  const e = new TypingEngine(MODES.arcade, DEFAULT_SETTINGS, [item]);
  e.start(0);
  const ok = [...keys].map((c) => e.type(c, 1));
  return { e, item, ok, done: e.results[0]?.outcome === 'EARLY_CLEAR' };
}

describe('ローマ字の打ち方', () => {
  it('標準の綴り', () => {
    expect(spell('いっせきにちょう')).toBe('issekinichou');
    expect(spell('しんめんそか')).toBe('shinmensoka');
    expect(spell('ノルウェー')).toBe('noruwe-');
    expect(spell('ニュージーランド')).toBe('nyu-ji-rando');
  });

  it('どの流儀でも打ち切れる', () => {
    for (const keys of ['shimensoka', 'simensoka', 'cimennsoca', 'shimexnsoka']) expect(play('四面楚歌', keys).done, keys).toBe(true);
    for (const keys of ['issekinichou', 'ixtusekinityou', 'iltusekinicyou']) expect(play('一石二鳥', keys).done, keys).toBe(true);
    for (const keys of ['fujisan', 'fujisann', 'huzisann']) expect(play('富士山', keys).done, keys).toBe(keys !== 'fujisan');
  });

  it('語末と母音の前の「ん」は nn が要る', () => {
    expect(spell('かんい', 'kani')).toBeNull();
    expect(spell('かんい')).toBe('kanni');
    expect(spell('ほん', 'hon')).toBe('honn');
  });

  it('違う字は誤打になり、綴りは変わらない', () => {
    const { e, ok } = play('四面楚歌', 'sx');
    expect(ok).toEqual([true, false]);
    expect(e.answer.startsWith('s')).toBe(true);
    expect(e.typed).toBe(1);
  });

  it('長い答えは考える時間が延びる', () => {
    const { e, item } = play('聞くは一時の恥聞かぬは一生の恥', '');
    expect(e.phaseLimitMs).toBe(DEFAULT_SETTINGS.countdownSec * 1000 + item.word.length * 350);
  });
});

describe('かなの教材のデータ', () => {
  it('すべて打ち方があり、画面のキーボードで打てる', () => {
    for (const id of ['phrase', 'place'] as const) {
      const board = SUBJECTS[id].keyboard.join('');
      for (const w of wordsOfSubject(id)) {
        expect(w.word, w.display).toMatch(/^[a-z-]+$/);
        expect([...w.word].every((c) => board.includes(c)), w.display).toBe(true);
        const e = new TypingEngine(MODES.review, DEFAULT_SETTINGS, [w]);
        e.start(0);
        for (const c of w.word) e.type(c, 1);
        expect(e.results[0]?.outcome, w.display).toBe('EARLY_CLEAR');
      }
    }
  });

  it('都道府県は47', () => {
    expect(wordsOf('jp1')).toHaveLength(47);
  });
});
