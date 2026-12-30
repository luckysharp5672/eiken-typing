import type { ChemCourse, EikenLevel, GameSettings, Level, PhraseCourse, PlaceCourse, Subject } from './types';

/** 教材ごとの違いはここに集める。モードとは独立で、どの組み合わせでも遊べる */
export interface SubjectConfig {
  id: Subject;
  tab: string;
  title: string;
  tagline: string;
  /** 出題するものの呼び名（「苦手な○○」） */
  noun: string;
  /** 数え方 */
  unit: string;
  levels: { id: Level; label: string }[];
  /** メニューに出す打ち方の補足 */
  hint: string;
  /** 答えに使う文字。これ以外のキーは誤打に数えない */
  keys: RegExp;
  keyboard: string[];
}

export const SUBJECTS: Record<Subject, SubjectConfig> = {
  english: {
    id: 'english',
    tab: '英単語',
    title: 'EIKEN',
    tagline: '日本語を見て、答えが出る前に打ち切れ',
    noun: '単語',
    unit: '語',
    levels: [
      { id: '5', label: '5級' },
      { id: '4', label: '4級' },
      { id: '3', label: '3級' },
      { id: 'pre2', label: '準2級' },
      { id: '2', label: '2級' },
      { id: 'pre1', label: '準1級' },
      { id: '1', label: '1級' },
    ],
    hint: '',
    keys: /^[A-Za-z'-]$/,
    keyboard: ['qwertyuiop', 'asdfghjkl', "zxcvbnm'-"],
  },
  chemistry: {
    id: 'chemistry',
    tab: '化学',
    title: 'CHEMICAL',
    tagline: '名前を見て、記号が出る前に打ち切れ',
    noun: '記号',
    unit: '問',
    levels: [
      { id: 'el1', label: '元素 1〜20番' },
      { id: 'el2', label: '元素 21番〜' },
      { id: 'fm1', label: '化学式 基本' },
      { id: 'fm2', label: '化学式 発展' },
      { id: 'ion', label: 'イオン' },
    ],
    hint: '大文字・小文字を区別。小さい数字や電荷も続けて打つ（SO₄²⁻ は SO42-）',
    keys: /^[A-Za-z0-9()+-]$/,
    keyboard: ['1234567890', 'qwertyuiop', 'asdfghjkl+', 'zxcvbnm()-'],
  },
  phrase: {
    id: 'phrase',
    tab: '四字熟語・ことわざ',
    title: 'KOTOBA',
    tagline: '意味を読んで、答えが出る前に打ち切れ',
    noun: '言葉',
    unit: '問',
    levels: [
      { id: 'yj1', label: '四字熟語 基本' },
      { id: 'yj2', label: '四字熟語 発展' },
      { id: 'kt1', label: 'ことわざ 基本' },
      { id: 'kt2', label: 'ことわざ 発展' },
    ],
    hint: '読みをローマ字で打つ（shi と si、ん の n と nn など、どれでも正解）',
    keys: /^[A-Za-z-]$/,
    keyboard: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm-'],
  },
  place: {
    id: 'place',
    tab: '地名',
    title: 'ATLAS',
    tagline: '説明を読んで、答えが出る前に地名を打ち切れ',
    noun: '地名',
    unit: '問',
    levels: [
      { id: 'jp1', label: '日本 都道府県' },
      { id: 'jp2', label: '日本 自然・名所' },
      { id: 'wd1', label: '世界 国' },
      { id: 'wd2', label: '世界 首都' },
    ],
    hint: '読みをローマ字で打つ。長音「ー」は - キー。都道府県は「県」「府」「都」を付けない',
    keys: /^[A-Za-z-]$/,
    keyboard: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm-'],
  },
};

export const subjectOf = (level: Level): Subject =>
  Object.values(SUBJECTS).find((s) => s.levels.some((l) => l.id === level))!.id;

export const currentLevel = (s: GameSettings): Level =>
  ({ english: s.eikenLevel, chemistry: s.chemCourse, phrase: s.phraseCourse, place: s.placeCourse })[s.subject];

export function setLevel(s: GameSettings, level: Level): void {
  const subject = subjectOf(level);
  if (subject === 'english') s.eikenLevel = level as EikenLevel;
  else if (subject === 'chemistry') s.chemCourse = level as ChemCourse;
  else if (subject === 'phrase') s.phraseCourse = level as PhraseCourse;
  else s.placeCourse = level as PlaceCourse;
}
