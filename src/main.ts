import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/share-tech-mono';
import './style.css';
import { wordsOf, wordsOfSubject } from './data/words';
import { MODES } from './engine/modes';
import { pickRandom, pickReview, weakWords } from './engine/picker';
import { TypingEngine, type EndReason } from './engine/TypingEngine';
import * as store from './store/progress';
import { currentLevel, setLevel, SUBJECTS, subjectOf } from './subjects';
import type { GameMode, GameSettings, WordItem, WordOutcome } from './types';
import { $ } from './view/dom';
import { formatAnswer } from './view/formula';
import { Fx } from './view/fx';
import { PlayView } from './view/play';
import { setVolume, sfx, speak, unlock } from './view/sound';

const settings = store.loadSettings();
const fx = new Fx($<HTMLCanvasElement>('fx'));
const pauseDialog = $<HTMLDialogElement>('pause');
const settingsDialog = $<HTMLDialogElement>('settings');
let mode: GameMode = 'arcade';
let engine: TypingEngine | null = null;
let view: PlayView | null = null;

function show(id: 'menu' | 'play' | 'result'): void {
  for (const s of ['menu', 'play', 'result']) $(s).hidden = s !== id;
}

// ---- メニュー ----
const subject = () => SUBJECTS[settings.subject];
const bestId = (m: GameMode) => (m !== 'review' ? `${m}/${currentLevel(settings)}` : settings.subject === 'english' ? 'review' : `review/${settings.subject}`);
const levelLabel = () => subject().levels.find((l) => l.id === currentLevel(settings))!.label;

function reviewCount(): number {
  const p = store.loadProgress();
  return wordsOfSubject(settings.subject).filter((w) => (p[w.id]?.reviewPriority ?? 0) > 0).length;
}

function renderMenu(): void {
  const weak = reviewCount();
  const sj = subject();
  $('titleSubject').textContent = sj.title;
  $('tagline').textContent = sj.tagline;
  $('subjects').replaceChildren(
    ...Object.values(SUBJECTS).map((s) => {
      const b = document.createElement('button');
      b.textContent = s.tab;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(s.id === settings.subject));
      b.onclick = () => {
        settings.subject = s.id;
        store.saveSettings(settings);
        renderMenu();
        $('startBtn').focus();
      };
      return b;
    }),
  );
  $('modes').replaceChildren(
    ...Object.values(MODES).map((m) => {
      const b = document.createElement('button');
      b.className = 'mode holo';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(m.id === mode));
      const title = document.createElement('b');
      title.textContent = m.title;
      const lead = document.createElement('span');
      lead.textContent = m.lead;
      const sub = document.createElement('small');
      sub.textContent = m.id === 'review' ? `苦手な${sj.noun} ${weak}${sj.unit}（全${sj.id === 'english' ? '級' : 'コース'}）` : `${levelLabel()}のベスト ${store.getBest(bestId(m.id)).toLocaleString()}`;
      b.append(title, lead, sub);
      b.onclick = () => {
        mode = m.id;
        renderMenu();
        $('startBtn').focus();
      };
      return b;
    }),
  );
  $('levels').classList.toggle('off', mode === 'review');
  $('levels').replaceChildren(
    ...sj.levels.map((l) => {
      const b = document.createElement('button');
      b.textContent = l.label;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(l.id === currentLevel(settings)));
      b.disabled = mode === 'review';
      b.onclick = () => {
        setLevel(settings, l.id);
        store.saveSettings(settings);
        renderMenu();
        $('startBtn').focus();
      };
      return b;
    }),
  );
  const available = mode === 'review' ? weak : wordsOf(currentLevel(settings)).length;
  $<HTMLButtonElement>('startBtn').disabled = available === 0;
  $('menuNote').textContent =
    available === 0
      ? `復習する${sj.noun}はまだありません。ほかのモードで遊ぶと、答えを見る前に打てなかった${sj.noun}がここにたまります`
      : `${Math.min(available, settings.questionCount)}${sj.unit}を出題　考える時間 ${settings.countdownSec}秒`;
  $('subjectHint').textContent = sj.hint;
}

function toMenu(): void {
  engine = null;
  renderMenu();
  show('menu');
  $('startBtn').focus();
}

// ---- プレイ ----
function wordsFor(m: GameMode): WordItem[] {
  return m === 'review'
    ? pickReview(wordsOfSubject(settings.subject), store.loadProgress(), settings.questionCount)
    : pickRandom(wordsOf(currentLevel(settings)), settings.questionCount);
}

function startGame(m: GameMode, words: WordItem[]): void {
  if (!words.length) return toMenu();
  unlock();
  mode = m;
  (document.activeElement as HTMLElement | null)?.blur();
  const e = new TypingEngine(MODES[m], { ...settings }, words, (ev) => {
    view?.onEvent(ev);
    if (ev.type === 'outcome') store.recordResult(ev.result);
    if (ev.type === 'finish') finish(ev.reason);
  });
  view = new PlayView(e, fx, SUBJECTS[subjectOf(words[0].level)]);
  engine = e;
  show('play');
  e.start(performance.now());
}

function saveLog(e: TypingEngine): void {
  store.saveSession({ playedAt: new Date().toISOString(), mode: e.mode.id, score: e.score, keys: e.keyLog });
}

function pause(): void {
  if (!engine || engine.paused || engine.phase === 'finished') return;
  engine.advance(performance.now());
  // 進めたことで、ちょうど終わる場合がある
  if (!engine || (engine as TypingEngine).phase === 'finished') return;
  engine.pause();
  window.speechSynthesis?.cancel();
  $('play').style.visibility = 'hidden'; // 止めて考えられないように問題を隠す
  pauseDialog.returnValue = '';
  pauseDialog.showModal();
}

pauseDialog.addEventListener('close', () => {
  $('play').style.visibility = '';
  if (!engine) return;
  if (pauseDialog.returnValue === 'quit') {
    saveLog(engine);
    toMenu();
  } else engine.resume(performance.now());
});

/** 日本語入力がオンでも、押した物理キーから文字を取り出す */
function charOf(e: KeyboardEvent): string | null {
  let c = e.key.length === 1 ? e.key : null;
  if (e.key === 'Process' || e.isComposing) {
    const m = /^(?:Key([A-Z])|(?:Digit|Numpad)([0-9]))$/.exec(e.code);
    // 記号の位置は日本語配列とみなす
    if (m?.[1]) c = e.shiftKey ? m[1] : m[1].toLowerCase();
    else if (m && !(e.shiftKey && e.code.startsWith('Digit'))) c = m[2];
    else c = ({ Digit8: '(', Digit9: ')', Semicolon: '+', NumpadAdd: '+', Minus: '-', NumpadSubtract: '-' } as Record<string, string>)[e.code] ?? null;
  }
  return c && subject().keys.test(c) ? c : null;
}

document.addEventListener('keydown', (e) => {
  if (!engine || engine.paused || engine.phase === 'finished') return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const now = performance.now();
  const isSpace = e.code === 'Space';
  const char = charOf(e);
  if (e.key === 'Tab' || e.key === 'Enter' || e.key === 'Escape' || isSpace || char) e.preventDefault();
  if (e.repeat) return;
  if (char || isSpace || e.key === 'Tab') sfx.key(!char);

  if (e.key === 'Escape') pause();
  else if (e.key === 'Tab') engine.reveal(now);
  else if (e.key === 'Enter') engine.item && speak(engine.item, engine.phase !== 'blind');
  else if (isSpace) engine.skip(now);
  else if (char) {
    const v = view;
    const ok = engine.type(char, now);
    if (ok !== null) v?.flashKey(char, ok);
  }
});
document.addEventListener('visibilitychange', () => document.hidden && pause());
window.addEventListener('blur', pause);
$('soundBtn').onclick = () => {
  if (engine?.item) speak(engine.item, engine.phase !== 'blind');
  $('soundBtn').blur();
};

// ---- リザルト ----
const OUTCOME_LABEL: Record<WordOutcome, string> = {
  EARLY_CLEAR: '早期回答',
  CLEAR: '答えを見て',
  TIMEOUT: '時間切れ',
  MISSED: 'ミス',
  SKIPPED: 'スキップ',
};
const END_TITLE: Record<EndReason, string> = { complete: 'COMPLETE!', timeup: 'TIME UP', gameover: 'GAME OVER' };

function finish(reason: EndReason): void {
  const e = engine!;
  engine = null;
  saveLog(e);
  sfx.finish();
  const id = bestId(e.mode.id);
  const isBest = store.submitBest(id, e.score);
  const okKeys = e.keyLog.filter((k) => k.ok).length;
  const early = e.results.filter((r) => r.outcome === 'EARLY_CLEAR').length;
  const cleared = early + e.results.filter((r) => r.outcome === 'CLEAR').length;

  $('resultTitle').textContent = END_TITLE[reason];
  $('resultMode').textContent = e.mode.title + `　${e.mode.id === 'review' ? subject().tab : levelLabel()}`;
  $('resultScore').textContent = e.score.toLocaleString();
  $('resultBest').textContent = isBest ? 'ベスト更新！' : `ベスト ${store.getBest(id).toLocaleString()}`;
  const stats: [string, string][] = [
    ['答えを見る前に打てた', `${early} / ${e.results.length}`],
    ['打ち切った', `${cleared} / ${e.results.length}`],
    ['最大コンボ', String(e.maxCombo)],
    ['正しく打てた割合', e.keyLog.length ? `${Math.round((okKeys / e.keyLog.length) * 100)}%` : '-'],
  ];
  $('resultStats').replaceChildren(
    ...stats.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      return [dt, dd];
    }),
  );
  $('resultWords').replaceChildren(
    ...e.results.map((r) => {
      const li = document.createElement('li');
      const word = document.createElement('b');
      word.append(...formatAnswer(r.item));
      const ja = document.createElement('span');
      ja.textContent = r.item.meaningJa;
      const o = document.createElement('span');
      o.className = `o-${r.outcome}`;
      o.textContent = OUTCOME_LABEL[r.outcome];
      const t = document.createElement('span');
      t.textContent = `${(r.latencyMs / 1000).toFixed(1)}秒`;
      li.append(word, ja, o, t);
      return li;
    }),
  );
  $('resultWords').scrollTop = 0;

  const weak = weakWords(e.results);
  const review = $<HTMLButtonElement>('reviewBtn');
  review.hidden = weak.length === 0;
  review.textContent = `今回の苦手 ${weak.length}${subject().unit}で復習スプリント`;
  review.onclick = () => startGame('review', pickRandom(weak, weak.length));
  const again = $<HTMLButtonElement>('againBtn');
  again.onclick = () => startGame(e.mode.id, wordsFor(e.mode.id));
  show('result');
  // 打ち続けていた勢いの Space / Enter で、ボタンを押してしまわないように少し待つ
  setTimeout(() => !$('result').hidden && (weak.length ? review : again).focus(), 700);
}
$('menuBtn').onclick = toMenu;

// ---- 設定 ----
function applySettings(): void {
  document.body.dataset.effect = settings.effectIntensity;
  fx.setIntensity(settings.effectIntensity);
  setVolume(settings.soundEnabled, settings.volume, settings.keyVolume);
  $('oCountdown').textContent = `${settings.countdownSec}秒`;
  $('oCount').textContent = `${settings.questionCount}問`;
  $('oVolume').textContent = String(settings.volume);
  $('oKeyVolume').textContent = settings.keyVolume ? String(settings.keyVolume) : 'なし';
}

function bindSettings(): void {
  const num = (id: string, key: 'countdownSec' | 'questionCount' | 'volume' | 'keyVolume') => {
    const el = $<HTMLInputElement>(id);
    el.value = String(settings[key]);
    el.oninput = () => {
      settings[key] = Number(el.value);
      changed();
    };
  };
  const bool = (id: string, key: 'soundEnabled' | 'showLengthHint' | 'showFirstLetter') => {
    const el = $<HTMLInputElement>(id);
    el.checked = settings[key];
    el.onchange = () => {
      settings[key] = el.checked;
      changed();
    };
  };
  const changed = () => {
    store.saveSettings(settings);
    applySettings();
  };
  num('sCountdown', 'countdownSec');
  num('sCount', 'questionCount');
  num('sVolume', 'volume');
  num('sKeyVolume', 'keyVolume');
  // 動かしながら、その大きさの打鍵音を聞けるようにする
  for (const id of ['sVolume', 'sKeyVolume']) {
    $(id).addEventListener('input', () => {
      unlock();
      sfx.key();
    });
  }
  bool('sSound', 'soundEnabled');
  bool('sLength', 'showLengthHint');
  bool('sFirst', 'showFirstLetter');
  const effect = $<HTMLSelectElement>('sEffect');
  effect.value = settings.effectIntensity;
  effect.onchange = () => {
    settings.effectIntensity = effect.value as GameSettings['effectIntensity'];
    changed();
  };
}
$('settingsBtn').onclick = () => {
  resetClear();
  settingsDialog.showModal();
};
settingsDialog.addEventListener('close', renderMenu);

// 2回押したときだけ消す
let armed = false;
function resetClear(): void {
  armed = false;
  $('clearBtn').textContent = '学習記録を消す';
}
$('clearBtn').onclick = () => {
  if (!armed) {
    armed = true;
    $('clearBtn').textContent = 'もう一度押すと消えます';
    return;
  }
  store.clearRecords();
  armed = false;
  $('clearBtn').textContent = '消しました';
};

$('startBtn').onclick = () => startGame(mode, wordsFor(mode));

// ---- 画面の大きさと描画ループ ----
function fit(): void {
  const s = Math.min(innerWidth / 1280, innerHeight / 720);
  $('stage').style.transform = `translate(-50%, -50%) scale(${s})`;
  fx.resize();
}
window.addEventListener('resize', fit);

let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
  last = now;
  if (engine) {
    engine.advance(performance.now());
    if (engine) view?.frame();
  }
  fx.frame(dt);
  requestAnimationFrame(loop);
}

fit();
bindSettings();
applySettings();
toMenu();
requestAnimationFrame(loop);
