/** ひらがなをローマ字で打つときの、打ち方のゆれを吸収する */

// 先頭が画面に出す打ち方。以降はどれで打っても正解
const TABLE: Record<string, string> = {};
const rows = `
あ a|い i|う u|え e|お o
か ka,ca|き ki|く ku,cu,qu|け ke|こ ko,co
さ sa|し shi,si,ci|す su|せ se,ce|そ so
た ta|ち chi,ti|つ tsu,tu|て te|と to
な na|に ni|ぬ nu|ね ne|の no
は ha|ひ hi|ふ fu,hu|へ he|ほ ho
ま ma|み mi|む mu|め me|も mo
や ya|ゆ yu|よ yo
ら ra|り ri|る ru|れ re|ろ ro
わ wa|を wo
が ga|ぎ gi|ぐ gu|げ ge|ご go
ざ za|じ ji,zi|ず zu|ぜ ze|ぞ zo
だ da|ぢ di|づ du|で de|ど do
ば ba|び bi|ぶ bu|べ be|ぼ bo
ぱ pa|ぴ pi|ぷ pu|ぺ pe|ぽ po
ぁ xa,la|ぃ xi,li|ぅ xu,lu|ぇ xe,le|ぉ xo,lo
ゃ xya,lya|ゅ xyu,lyu|ょ xyo,lyo
しゃ sha,sya|しゅ shu,syu|しょ sho,syo
ちゃ cha,tya,cya|ちゅ chu,tyu,cyu|ちょ cho,tyo,cyo
じゃ ja,zya,jya|じゅ ju,zyu,jyu|じょ jo,zyo,jyo
きゃ kya|きゅ kyu|きょ kyo
にゃ nya|にゅ nyu|にょ nyo
ひゃ hya|ひゅ hyu|ひょ hyo
みゃ mya|みゅ myu|みょ myo
りゃ rya|りゅ ryu|りょ ryo
ぎゃ gya|ぎゅ gyu|ぎょ gyo
びゃ bya|びゅ byu|びょ byo
ぴゃ pya|ぴゅ pyu|ぴょ pyo
ー -|ゔ vu
ふぁ fa|ふぃ fi|ふぇ fe|ふぉ fo
ゔぁ va|ゔぃ vi|ゔぇ ve|ゔぉ vo
てぃ thi|でぃ dhi|でゅ dhu|とぅ twu|どぅ dwu
うぃ wi,whi|うぇ we,whe|うぉ who
しぇ she,sye|じぇ je,zye,jye|ちぇ che,tye,cye
つぁ tsa|つぇ tse|つぉ tso
`;
for (const cell of rows.trim().split(/[|\n]/)) {
  const [kana, spellings] = cell.split(' ');
  TABLE[kana] = spellings;
}

export const toHiragana = (s: string): string => s.replace(/[ァ-ヴ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

type Allow = ((first: string) => boolean) | null;
/** [打つ文字, 消費するかなの数, 次の文字への条件] */
type Option = [string, number, Allow];

function options(kana: string, i: number): Option[] {
  const c = kana[i];
  if (c === 'っ') {
    // 次の子音を重ねる。xtu / ltu と単独でも打てる
    const doubled = options(kana, i + 1)
      .map(([r]) => r[0])
      .filter((x) => !'aiueonxl'.includes(x));
    return [
      ...[...new Set(doubled)].map((x): Option => [x, 1, (f) => f === x]),
      ...['xtu', 'ltu', 'xtsu'].map((r): Option => [r, 1, null]),
    ];
  }
  if (c === 'ん') {
    const single: Option = ['n', 1, (f) => !'aiueony'.includes(f)];
    return [single, ['nn', 1, null], ['xn', 1, null]];
  }
  const found: Option[] = [];
  for (const n of [2, 1]) {
    const spellings = TABLE[kana.slice(i, i + n)];
    if (spellings && i + n <= kana.length) found.push(...spellings.split(',').map((r): Option => [r, n, null]));
  }
  return found;
}

/**
 * prefix で始まる、かな全体の打ち方を1つ返す。打てない並びなら null。
 * prefix が空なら、画面に出す標準の打ち方になる。
 */
export function spell(text: string, prefix = ''): string | null {
  const kana = toHiragana(text);
  const walk = (i: number, rest: string, allow: Allow): string | null => {
    // 条件が残ったまま終わるのは不可（語末の「ん」は nn）
    if (i >= kana.length) return rest === '' && !allow ? '' : null;
    for (const [r, n, next] of options(kana, i)) {
      if (allow && !allow(r[0])) continue;
      if (!(rest.length <= r.length ? r.startsWith(rest) : rest.startsWith(r))) continue;
      const tail = walk(i + n, rest.slice(r.length), next);
      if (tail !== null) return r + tail;
    }
    return null;
  };
  return walk(0, prefix, null);
}
