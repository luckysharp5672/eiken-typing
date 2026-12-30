export type EikenLevel = '5' | '4' | '3' | 'pre2' | '2' | 'pre1' | '1';
export type ChemCourse = 'el1' | 'el2' | 'fm1' | 'fm2' | 'ion';
export type PhraseCourse = 'yj1' | 'yj2' | 'kt1' | 'kt2';
export type PlaceCourse = 'jp1' | 'jp2' | 'wd1' | 'wd2';
export type Level = EikenLevel | ChemCourse | PhraseCourse | PlaceCourse;
export type Subject = 'english' | 'chemistry' | 'phrase' | 'place';
export type GameMode = 'arcade' | 'survival' | 'review';
export type WordOutcome = 'EARLY_CLEAR' | 'CLEAR' | 'TIMEOUT' | 'MISSED' | 'SKIPPED';

export interface WordItem {
  id: string;
  word: string;
  pos: string;
  meaningJa: string;
  /** 化学では空 */
  exampleEn: string;
  /** 化学では手がかりの一言 */
  exampleJa: string;
  level: Level;
  /** 固有名詞・化学記号。大文字・小文字まで合わせて打つ */
  caseSensitive?: boolean;
  /** イオンの電荷が始まる位置（上付きで見せる） */
  chargeFrom?: number;
  /** かなで答える教材の、打つ読み。word にはその標準のローマ字が入る */
  kana?: string;
  /** かなで答える教材の、漢字などの表記 */
  display?: string;
  /** 長い答えのぶん、考える時間と打てる誤りを増やす */
  extraMs?: number;
  extraMisses?: number;
}

export interface WordProgress {
  wordId: string;
  attempts: number;
  earlyClears: number;
  revealedClears: number;
  misses: number;
  skips: number;
  avgLatencyMs: number;
  lastOutcome: WordOutcome;
  lastPlayedAt: string; // ISO8601
  reviewPriority: number; // 高いほど復習スプリントで優先。0 は対象外
}

export interface GameSettings {
  subject: Subject;
  countdownSec: number;
  eikenLevel: EikenLevel;
  chemCourse: ChemCourse;
  phraseCourse: PhraseCourse;
  placeCourse: PlaceCourse;
  questionCount: number;
  soundEnabled: boolean;
  volume: number; // 0〜100
  keyVolume: number; // 打鍵音だけの大きさ 0〜100（0 で鳴らさない）
  effectIntensity: 'low' | 'normal' | 'high';
  showLengthHint: boolean;
  showFirstLetter: boolean;
}

export interface WordResult {
  item: WordItem;
  outcome: WordOutcome;
  /** 出題から決着まで */
  latencyMs: number;
  missKeys: number;
  points: number;
}

/** 打鍵ログ1件。t は出題からのミリ秒 */
export interface KeyLog {
  wordId: string;
  t: number;
  key: string;
  ok: boolean;
}
