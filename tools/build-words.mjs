// data/words.tsv（英単語）・data/chemistry.tsv（化学） → src/data/words/<級・コース>.json
// 中身を差し替えるときは tsv を直して（Excel・スプレッドシートから貼り付け可） npm run words
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = ['5', '4', '3', 'pre2', '2', 'pre1', '1'];
const COURSES = ['el1', 'el2', 'fm1', 'fm2', 'ion'];
// かなで答える教材：tsv → [コース一覧, 品詞欄に出す名前]
const KANA_FILES = {
  'phrases.tsv': { yj1: '四字熟語', yj2: '四字熟語', kt1: 'ことわざ', kt2: 'ことわざ' },
  'places.tsv': { jp1: '都道府県', jp2: '自然・名所', wd1: '国', wd2: '首都' },
};
const KANA_COURSES = Object.values(KANA_FILES).flatMap(Object.keys);
const hira = (s) => s.replace(/[ァ-ヴ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const read = (name) => readFileSync(join(root, 'data', name), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
const byLevel = Object.fromEntries([...LEVELS, ...COURSES, ...KANA_COURSES].map((l) => [l, []]));
const errors = [];
const seen = new Set();

read('words.tsv').forEach((line, i) => {
  if (i === 0 || !line.trim()) return;
  const [level, word, pos, meaningJa, exampleEn, exampleJa, flags = ''] = line.split('\t').map((s) => s.trim());
  const where = `words.tsv ${i + 1}行目 ${word ?? ''}`;
  if (!LEVELS.includes(level)) return errors.push(`${where}: 級「${level}」は ${LEVELS.join('/')} のどれかにする`);
  if (!word || !pos || !meaningJa || !exampleEn || !exampleJa) return errors.push(`${where}: 空の列がある`);
  // スペースはスキップに使うので、熟語は入れられない
  if (!/^[A-Za-z][A-Za-z'-]*$/.test(word)) return errors.push(`${where}: 使えるのは英字・ハイフン・アポストロフィだけ`);
  if (!new RegExp(`\\b${word}\\b`, 'i').test(exampleEn)) errors.push(`${where}: 例文に見出し語がそのままの形で出てこない（伏字にできない）`);
  // id は級＋語。並べ替えや追加をしても学習記録がずれない
  const id = `${level}-${word.toLowerCase()}`;
  if (seen.has(id)) errors.push(`${where}: 同じ級に重複`);
  seen.add(id);
  const item = { id, word, pos, meaningJa, exampleEn, exampleJa, level };
  if (flags.split(',').includes('case')) item.caseSensitive = true;
  byLevel[level].push(item);
});

read('chemistry.tsv').forEach((line, i) => {
  if (i === 0 || !line.trim()) return;
  const [level, symbol, pos, meaningJa, note] = line.split('\t').map((s) => s.trim());
  const where = `chemistry.tsv ${i + 1}行目 ${symbol ?? ''}`;
  if (!COURSES.includes(level)) return errors.push(`${where}: コース「${level}」は ${COURSES.join('/')} のどれかにする`);
  if (!symbol || !pos || !meaningJa || !note) return errors.push(`${where}: 空の列がある`);
  // 電荷は ^ のあとに書く（SO4^2-）。打つときは ^ を除いた文字をそのまま続ける
  if (!/^[A-Za-z0-9()]+(\^\d?[+-])?$/.test(symbol)) return errors.push(`${where}: 記号の書き方が違う（例 Ca(OH)2、SO4^2-）`);
  const word = symbol.replace('^', '');
  if ((note.match(/[A-Za-z0-9()+-]+/g) ?? []).includes(word)) errors.push(`${where}: 一言に答えが入っている`);
  const id = `${level}-${word}`; // Co と CO があるので大文字・小文字は残す
  if (seen.has(id)) errors.push(`${where}: 同じコースに重複`);
  seen.add(id);
  const item = { id, word, pos, meaningJa, exampleEn: '', exampleJa: note, level, caseSensitive: true };
  if (symbol.includes('^')) item.chargeFrom = symbol.indexOf('^');
  byLevel[level].push(item);
});

for (const [file, courses] of Object.entries(KANA_FILES)) {
  const clues = new Set();
  read(file).forEach((line, i) => {
    if (i === 0 || !line.trim()) return;
    const [level, display, kana, meaningJa, note] = line.split('\t').map((s) => s.trim());
    const where = `${file} ${i + 1}行目 ${display ?? ''}`;
    if (!courses[level]) return errors.push(`${where}: コース「${level}」は ${Object.keys(courses).join('/')} のどれかにする`);
    if (!display || !kana || !meaningJa || !note) return errors.push(`${where}: 空の列がある`);
    if (!/^[ぁ-ゔァ-ヴー]+$/.test(kana)) return errors.push(`${where}: 読みは、かなと「ー」だけにする`);
    const clue = meaningJa + note;
    if (clue.includes(display) || hira(clue).includes(hira(kana))) errors.push(`${where}: 問題文に答えが入っている`);
    if (clues.has(level + clue)) errors.push(`${where}: 同じコースに同じ問題文がある`);
    clues.add(level + clue);
    const id = `${level}-${display}`;
    if (seen.has(id)) errors.push(`${where}: 同じコースに重複`);
    seen.add(id);
    // word（ローマ字）は読み込むときに kana から作る
    byLevel[level].push({ id, word: '', pos: courses[level], meaningJa, exampleEn: '', exampleJa: note, level, kana, display });
  });
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
mkdirSync(join(root, 'src/data/words'), { recursive: true });
for (const l of [...LEVELS, ...COURSES, ...KANA_COURSES]) {
  writeFileSync(join(root, `src/data/words/${l}.json`), JSON.stringify(byLevel[l], null, 2) + '\n');
  console.log(l, byLevel[l].length);
}
