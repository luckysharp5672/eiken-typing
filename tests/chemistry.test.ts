import { describe, expect, it } from 'vitest';
import { wordsOf, wordsOfSubject } from '../src/data/words';
import { TypingEngine } from '../src/engine/TypingEngine';
import { MODES } from '../src/engine/modes';
import { DEFAULT_SETTINGS } from '../src/store/progress';
import { SUBJECTS, subjectOf } from '../src/subjects';
import { scriptOf } from '../src/view/formula';

const TABLE = (
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe ' +
  'Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr ' +
  'Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
).split(' ');
const chem = wordsOfSubject('chemistry');
const scripts = (word: string) => {
  const item = chem.find((w) => w.word === word)!;
  return [...word].map((_, i) => ({ sub: '_', sup: '^', '': '.' })[scriptOf(item, i)]).join('');
};

describe('化学のデータ', () => {
  it('元素記号と原子番号が周期表と一致する', () => {
    expect(TABLE).toHaveLength(118);
    for (const w of [...wordsOf('el1'), ...wordsOf('el2')]) {
      expect(`${w.word} ${/原子番号(\d+)/.exec(w.exampleJa)?.[1]}`).toBe(`${w.word} ${TABLE.indexOf(w.word) + 1}`);
    }
    expect(wordsOf('el1').map((w) => w.word)).toEqual(TABLE.slice(0, 20));
  });

  it('化学式は実在する元素記号だけでできていて、かっこが閉じている', () => {
    for (const w of [...wordsOf('fm1'), ...wordsOf('fm2'), ...wordsOf('ion')]) {
      const body = w.word.slice(0, w.chargeFrom);
      const symbols = body.match(/[A-Z][a-z]?/g) ?? [];
      expect(symbols.filter((s) => !TABLE.includes(s)), w.word).toEqual([]);
      expect(body.replace(/[A-Z][a-z]?|\d+|[()]/g, ''), w.word).toBe('');
      expect(body.split('(').length, w.word).toBe(body.split(')').length);
    }
  });

  it('同じコースに、見分けのつかない問題がない', () => {
    for (const l of SUBJECTS.chemistry.levels) {
      const names = wordsOf(l.id).map((w) => w.meaningJa);
      expect(new Set(names).size, l.label).toBe(names.length);
    }
  });

  it('すべての答えが、受け付けるキーと画面のキーボードで打てる', () => {
    for (const s of Object.values(SUBJECTS)) {
      const board = s.keyboard.join('');
      for (const w of wordsOfSubject(s.id)) for (const c of w.word) expect(s.keys.test(c) && board.includes(c.toLowerCase()), w.word).toBe(true);
    }
  });

  it('数字は下付き、電荷だけ上付き', () => {
    expect(scripts('Ca(OH)2')).toBe('......_');
    expect(scripts('NH4+')).toBe('.._^');
    expect(scripts('SO42-')).toBe('.._^^');
    expect(scripts('Cr2O72-')).toBe('.._._^^');
  });
});

describe('化学の判定', () => {
  it('大文字・小文字を区別する（Co と CO は別）', () => {
    const co = wordsOf('el2').find((w) => w.word === 'Co')!;
    const e = new TypingEngine(MODES.arcade, DEFAULT_SETTINGS, [co]);
    e.start(0);
    expect(e.type('C', 1)).toBe(true);
    expect(e.type('O', 2)).toBe(false);
    expect(e.type('o', 3)).toBe(true);
    expect(e.results[0].outcome).toBe('EARLY_CLEAR');
  });

  it('英単語と化学の出題は混ざらない', () => {
    expect(wordsOfSubject('english').every((w) => subjectOf(w.level) === 'english')).toBe(true);
    expect(wordsOfSubject('english')).toHaveLength(280);
    expect(chem).toHaveLength(162);
  });
});
