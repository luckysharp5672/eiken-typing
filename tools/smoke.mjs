// 実際の Chrome（画面なし）で通しで遊び、動作を確かめてスクリーンショットを撮る。
//   npm run build && npm run smoke -- <画像の保存先>
// 追加のパッケージは使わず、Chrome の開発者用プロトコルに直接つなぐ
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const out = resolve(process.argv[2] ?? join(tmpdir(), 'eiken-typing-shots'));
mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const words = ['5', '4', '3', 'pre2', '2', 'pre1', '1', 'el1', 'el2', 'fm1', 'fm2', 'ion'].flatMap((l) => JSON.parse(readFileSync(resolve(dist, `../src/data/words/${l}.json`), 'utf8')));

const server = createServer((q, s) => {
  const p = join(dist, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  try {
    if (!p.startsWith(dist)) throw 0;
    s.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p));
  } catch {
    s.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--mute-audio', '--no-first-run', '--window-size=1280,720', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'eiken-chrome-'))}`, 'about:blank']);
const limit = setTimeout(() => done(new Error('60秒で終わらなかった')), 60000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failed++;
  console.log(ok ? 'OK  ' : 'NG  ', name, extra);
};
function done(err) {
  clearTimeout(limit);
  if (err) console.error(err);
  chrome.kill();
  server.close();
  process.exit(err || failed ? 1 : 0);
}

try {
  const port = await new Promise((r) => {
    let buf = '';
    chrome.stderr.on('data', (d) => {
      buf += d;
      const m = /127\.0\.0\.1:(\d+)\//.exec(buf);
      if (m) r(m[1]);
    });
  });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const wait = new Map();
  const errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) wait.get(d.id)?.(d.result ?? d);
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((r) => (wait.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
  const text = (i) => ev(`document.getElementById('${i}').textContent`);
  const click = (i) => ev(`document.getElementById('${i}').click()`);
  const visible = (i) => ev(`!document.getElementById('${i}').hidden`);
  const shot = async (n) => writeFileSync(join(out, n + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const VK = { Escape: 27, Tab: 9, ' ': 32 };
  const press = async (key, code, extra = {}) => {
    if (VK[key]) extra = { ...extra, windowsVirtualKeyCode: VK[key] };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, ...(key.length === 1 && key !== ' ' ? { text: key } : {}), ...extra });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
  };
  const letter = (c) => press(c, 'Key' + c.toUpperCase());
  const current = async () => {
    const [ja, ex] = [await text('meaning'), await text('exampleJa')];
    return words.find((w) => w.meaningJa === ja && w.exampleJa === ex)?.word;
  };
  // 撮影などで時間がずれても崩れないよう、次の語が出るまで待つ
  const nextWord = async () => {
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('#play:not([hidden]) .cell.cur')`)) return;
      await sleep(50);
    }
  };
  const cells = () => ev(`[...document.getElementById('word').children].map(c=>c.textContent||'_').join('')`);
  const stored = (k) => ev(`localStorage.getItem('eiken-typing/${k}')`).then((s) => JSON.parse(s));

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const url = `http://127.0.0.1:${server.address().port}/`;
  // 打鍵音（雑音の音源を使うのはこれだけ）が鳴った回数を数える
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__clicks=0;{const s=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){window.__clicks++;return s.apply(this,a)}}` });
  await send('Page.navigate', { url });
  await sleep(900);
  await shot('1-menu');
  await ev(`document.querySelectorAll('#modes button')[2].click()`);
  check('記録がないと復習は始められない', await ev(`document.getElementById('startBtn').disabled`));
  await click('settingsBtn');
  await sleep(150);
  await shot('2-settings');
  const slide = (id, v) => ev(`(()=>{const c=document.getElementById('${id}');c.value=${v};c.dispatchEvent(new Event('input'))})()`);
  const n0 = await ev('window.__clicks');
  await slide('sKeyVolume', 80);
  const n1 = await ev('window.__clicks');
  await slide('sKeyVolume', 0);
  check('打鍵音の大きさを変えると試し鳴りし、0なら鳴らない', n1 === n0 + 1 && (await ev('window.__clicks')) === n1, await text('oKeyVolume'));
  await slide('sKeyVolume', 70);
  check('打鍵音の大きさが保存される', (await stored('settings')).keyVolume === 70);
  await ev(`(()=>{const c=document.getElementById('sCount');c.value=5;c.dispatchEvent(new Event('input'));document.getElementById('settings').close()})()`);

  // Arcade：早期回答・開示・スキップ・ミス・日本語入力オン
  await ev(`document.querySelectorAll('#modes button')[0].click()`);
  await click('startBtn');
  await sleep(200);
  let w = await current();
  check('考える間は答えが見えない', (await cells()) === '_'.repeat(w.length) && !(await text('example')).toLowerCase().includes(w.toLowerCase()), await text('example'));
  for (const c of w.slice(0, 2)) await letter(c);
  await sleep(120);
  await shot('3-blind');
  for (const c of w.slice(2)) await letter(c);
  check('早期回答になる', (await text('callout')).startsWith('EARLY'), await text('callout'));
  await sleep(60);
  await shot('4-early');
  await nextWord();
  w = await current();
  await press('Tab', 'Tab');
  await letter(w[0]);
  await sleep(120);
  check('Tab で答えが出る', (await cells()) === w, await cells());
  await shot('5-revealed');
  await press('Escape', 'Escape');
  await sleep(150);
  check('Esc でポーズ', await ev(`document.getElementById('pause').open`));
  await shot('6-pause');
  const left = await text('phaseLeft');
  await sleep(400);
  await press('Escape', 'Escape');
  await sleep(60);
  check('ポーズ中は時間が止まり、Esc でもどる', !(await ev(`document.getElementById('pause').open`)) && left - (await text('phaseLeft')) < 0.3, `${left} → ${await text('phaseLeft')}`);
  for (const c of w.slice(1)) await letter(c);
  check('答えを見て打つと CLEAR', (await text('callout')).startsWith('CLEAR'), await text('callout'));
  await nextWord();
  await press(' ', 'Space');
  check('Space でスキップ', (await text('callout')) === 'SKIP');
  await sleep(100);
  await shot('7-skip');
  await nextWord();

  w = await current();
  const bad = w[0].toLowerCase() === 'q' ? 'z' : 'q';
  const clicks = await ev('window.__clicks');
  for (let i = 0; i < 5; i++) await letter(bad);
  check('打つたびに打鍵音が鳴る', (await ev('window.__clicks')) - clicks === 5);
  check('5回まちがえると MISS', (await text('callout')) === 'MISS');
  await nextWord();

  w = await current();
  await ev(`(()=>{for(const c of ${JSON.stringify(w)})document.dispatchEvent(new KeyboardEvent('keydown',{key:'Process',code:'Key'+c.toUpperCase(),shiftKey:c!==c.toLowerCase(),bubbles:true,cancelable:true}))})()`);
  check('日本語入力がオンでも打てる', (await text('callout')).startsWith('EARLY'), await text('callout'));
  await sleep(1000);
  check('リザルトが出る', await visible('result'), await text('reviewBtn'));
  await shot('8-result');
  const prog = await stored('progress');
  check('進み具合が保存される', Object.keys(prog).length === 5 && Object.values(prog).filter((p) => p.reviewPriority > 0).length === 3);
  check('打鍵ログが保存される', (await stored('sessions'))[0].keys.length > 10);

  // 1クリックで復習へ
  await click('reviewBtn');
  await sleep(200);
  check('今回の苦手だけで復習が始まる', (await text('count')) === '1/3' && (await visible('play')), await text('count'));
  for (let i = 0; i < 3; i++) {
    for (const c of await current()) await letter(c);
    await sleep(900);
  }
  check('早期回答すると復習から外れる', Object.values(await stored('progress')).every((p) => p.reviewPriority <= 1));
  await click('menuBtn');

  // Survival（1級＝長い語）と、文字数を隠す設定
  await ev(`document.querySelectorAll('#modes button')[1].click()`);
  await ev(`document.querySelectorAll('#levels button')[6].click()`);
  await click('startBtn');
  await sleep(200);
  w = await current();
  for (const c of w.slice(0, 4)) {
    await letter(c);
    await sleep(270);
  }
  check('1級の単語が出る', words.find((x) => x.word === w)?.level === '1', w);
  await shot('9-survival');
  await press('Escape', 'Escape');
  await sleep(100);
  await ev(`document.querySelector('#pause [value=quit]').click()`);
  await ev(`(()=>{const c=document.getElementById('sLength');c.checked=false;c.dispatchEvent(new Event('change'))})()`);
  await click('startBtn');
  await sleep(150);
  check('文字数を隠すと長さが出ない', (await cells()) === '_' && (await text('example')).includes('_____'), await text('example'));
  await press('Escape', 'Escape');
  await sleep(100);
  await ev(`document.querySelector('#pause [value=quit]').click()`);

  // 化学：発展の化学式とイオン
  await ev(`(()=>{const c=document.getElementById('sLength');c.checked=true;c.dispatchEvent(new Event('change'))})()`);
  await ev(`document.querySelectorAll('#subjects button')[1].click()`);
  await ev(`document.querySelectorAll('#modes button')[2].click()`);
  check('化学の復習に英単語が混ざらない', await ev(`document.getElementById('startBtn').disabled`));
  await ev(`document.querySelectorAll('#modes button')[0].click()`);
  await ev(`document.querySelectorAll('#levels button')[4].click()`);
  await shot('10-chem-menu');
  await click('startBtn');
  await sleep(150);
  w = await current();
  check('化学でも考える間は答えが見えない', (await cells()) === '_'.repeat(w.length), w);
  await shot('11-chem-blind');
  await press('Tab', 'Tab');
  await sleep(80);
  await shot('12-chem-revealed');
  for (const c of w) await letter(c);
  check('電荷まで打つと CLEAR', (await text('callout')).startsWith('CLEAR'), w);
  await nextWord();
  w = await current();
  await ev(`(()=>{for(const c of ${JSON.stringify(w)}){const d=/[0-9]/.test(c),l=/[a-z]/i.test(c);document.dispatchEvent(new KeyboardEvent('keydown',{key:'Process',code:l?'Key'+c.toUpperCase():d?'Digit'+c:c==='+'?'Semicolon':'Minus',shiftKey:/[A-Z+]/.test(c),bubbles:true,cancelable:true}))}})()`);
  check('日本語入力がオンでも化学式を打てる', (await text('callout')).startsWith('EARLY'), w);
  for (let i = 0; i < 3; i++) {
    await nextWord();
    await press(' ', 'Space');
  }
  await sleep(2600);
  check('化学のリザルトが出る', await visible('result'), await text('reviewBtn'));
  await shot('13-chem-result');
  await click('menuBtn');
  await ev(`document.querySelectorAll('#modes button')[1].click()`);
  await ev(`document.querySelectorAll('#levels button')[3].click()`);
  await click('startBtn');
  await sleep(150);
  await press('Tab', 'Tab');
  await sleep(80);
  await shot('14-chem-survival');
  await press('Escape', 'Escape');
  await sleep(100);
  await ev(`document.querySelector('#pause [value=quit]').click()`);

  // かなの教材：答えはローマ字なので、開いてからマスを読む
  for (const [tab, level, name] of [[2, 2, 'phrase'], [3, 3, 'place']]) {
    await ev(`document.querySelectorAll('#subjects button')[${tab}].click()`);
    await ev(`document.querySelectorAll('#modes button')[0].click()`);
    await ev(`document.querySelectorAll('#levels button')[${level}].click()`);
    await shot(`15-${name}-menu`);
    await click('startBtn');
    await sleep(150);
    check(`${name}：考える間は表記が伏せてある`, /^○+$/.test(await text('display')), await text('display'));
    await shot(`16-${name}-blind`);
    await press('Tab', 'Tab');
    await sleep(80);
    const romaji = await cells();
    check(`${name}：答えが出る`, /^[a-z-]+$/.test(romaji) && !(await text('display')).includes('○'), `${await text('display')} ${romaji}`);
    await shot(`17-${name}-revealed`);
    for (const c of romaji) await press(c, c === '-' ? 'Minus' : 'Key' + c.toUpperCase());
    check(`${name}：打ち切れる`, (await text('callout')).startsWith('CLEAR'), await text('callout'));
    for (let i = 0; i < 4; i++) {
      await nextWord();
      await press(' ', 'Space');
    }
    await sleep(2600);
    await shot(`18-${name}-result`);
    await click('menuBtn');
  }
  check('実行中のエラーなし', errors.length === 0, errors.join('\n'));
  console.log('画像:', out);
  done();
} catch (e) {
  done(e);
}
