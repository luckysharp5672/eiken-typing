/** プレイ画面。エンジンの状態を写すだけで、ルールは持たない */
import type { EngineEvent, TypingEngine } from '../engine/TypingEngine';
import { FAIL_OUTCOMES } from '../engine/TypingEngine';
import { splitExample } from '../engine/picker';
import type { SubjectConfig } from '../subjects';
import type { WordOutcome } from '../types';
import { $, setText } from './dom';
import { toHiragana } from '../engine/romaji';
import { scriptOf } from './formula';
import { COLORS, drawLane, type Fx } from './fx';
import { sfx } from './sound';

const CALLOUT: Record<WordOutcome, string> = {
  EARLY_CLEAR: 'EARLY BONUS',
  CLEAR: 'CLEAR',
  TIMEOUT: 'TIME OUT',
  MISSED: 'MISS',
  SKIPPED: 'SKIP',
};

export class PlayView {
  private keys = new Map<string, HTMLElement>();
  private lane = $<HTMLCanvasElement>('lane');
  private beat = 0;
  private shift: HTMLElement | null = null;

  constructor(private engine: TypingEngine, private fx: Fx, subject: SubjectConfig) {
    const kb = $('keyboard');
    kb.replaceChildren(
      ...subject.keyboard.map((row, i, rows) => {
        const div = document.createElement('div');
        // 大文字や記号で Shift が要ることを、次のキーと一緒に光らせて教える
        if (subject.id === 'chemistry' && i === rows.length - 1) {
          this.shift = document.createElement('span');
          this.shift.textContent = 'Shift';
          this.shift.className = 'shift';
          div.append(this.shift);
        }
        for (const k of row) {
          const s = document.createElement('span');
          s.textContent = k;
          this.keys.set(k, s);
          div.append(s);
        }
        return div;
      }),
    );
    kb.classList.toggle('four', subject.keyboard.length > 3);
    $('play').dataset.subject = subject.id;
    const m = engine.mode;
    $('modeName').textContent = m.title;
    $('lifeCell').hidden = m.lives === null;
    $('timeCell').hidden = !m.totalMs;
    $('rhythm').hidden = !m.rhythm;
    this.callout('', '');
  }

  onEvent(e: EngineEvent): void {
    const { engine, fx } = this;
    switch (e.type) {
      case 'word':
        this.callout('', '');
        this.renderWord();
        break;
      case 'hit': {
        const cell = $('word').children[e.index] ?? null;
        const color = e.judge === 'PERFECT' ? COLORS.gold : COLORS.cyan;
        this.renderWord();
        // 描き直したあとの、同じ位置のマスから出す
        fx.burst($('word').children[e.index] ?? cell, color, e.judge === 'PERFECT' ? 16 : 9);
        sfx.hit(e.index, e.judge === 'PERFECT');
        if (engine.mode.rhythm) this.callout(e.judge ?? '', e.judge === 'PERFECT' ? 'gold' : '');
        break;
      }
      case 'miss':
        sfx.miss();
        if (engine.mode.rhythm) this.callout('', '');
        if (fx.power >= 1) restart($('word'), 'shake');
        break;
      case 'reveal':
        sfx.reveal();
        this.renderWord();
        break;
      case 'outcome': {
        const { outcome, points } = e.result;
        const fail = FAIL_OUTCOMES.includes(outcome);
        this.renderWord();
        this.callout(
          CALLOUT[outcome] + (fail ? '' : `  ×${e.multiplier.toFixed(1)}  +${points.toLocaleString()}`),
          outcome === 'EARLY_CLEAR' ? 'gold' : fail ? 'bad' : '',
        );
        if (outcome === 'EARLY_CLEAR') {
          sfx.early();
          fx.flash(COLORS.gold, 0.1);
          for (const c of $('word').children) fx.burst(c, Math.random() < 0.5 ? COLORS.gold : COLORS.mag, 14, 420);
        } else if (outcome === 'CLEAR') {
          sfx.clear();
          fx.burst($('word'), COLORS.cyan, 30, 380);
        } else sfx.fail();
        break;
      }
      case 'life':
        sfx.life(e.delta > 0);
        fx.popup($('lifeCell'), e.delta > 0 ? '+1' : '-1', e.delta > 0 ? COLORS.cyan : COLORS.red);
        if (e.delta < 0) fx.flash(COLORS.red, 0.1);
        break;
      case 'stage':
        fx.popup($('word'), `STAGE ${e.stage}  SPEED UP`, COLORS.mag);
        break;
      case 'beat':
        this.beat++;
        sfx.beat();
        break;
    }
  }

  /** 押したキーを光らせる */
  flashKey(key: string, ok: boolean): void {
    const el = this.keys.get(key.toLowerCase());
    if (!el) return;
    el.classList.remove('ok', 'ng');
    el.classList.add(ok ? 'ok' : 'ng');
    setTimeout(() => el.classList.remove('ok', 'ng'), 110);
  }

  /** 語・例文・次のキー。状態が変わったときだけ呼ぶ */
  private renderWord(): void {
    const { engine } = this;
    const item = engine.item;
    if (!item) return;
    const { showLengthHint, showFirstLetter } = engine.settings;
    const open = engine.phase !== 'blind';

    $('meaning').textContent = item.meaningJa;
    $('pos').textContent = item.pos;
    $('caseTag').hidden = !item.caseSensitive;
    $('exampleJa').textContent = item.exampleJa;
    const [before, hit, after] = splitExample(item.exampleEn, item.word);
    const em = document.createElement('em');
    em.textContent = open ? hit : '_'.repeat(showLengthHint ? hit.length : 5);
    $('example').replaceChildren(before, em, after);
    $('example').hidden = !item.exampleEn;

    // かなの教材は、表記と読みを答えと一緒に出す
    const reveal = $('display');
    reveal.hidden = !item.display;
    if (item.display) {
      const read = toHiragana(item.kana!) === toHiragana(item.display) ? '' : `（${item.kana}）`;
      reveal.textContent = open ? item.display + read : showLengthHint ? '○'.repeat([...item.display].length) : '？';
    }

    const word = $('word');
    // 文字数を隠すときは、打った分とカーソルだけを出す（幅からも長さを読めないようにする）
    const answer = engine.answer;
    const shown = open || showLengthHint ? answer.length : engine.typed + 1;
    word.style.setProperty('--cw', `${Math.min(74, Math.floor(1120 / Math.max(shown, 8)))}px`);
    word.replaceChildren(
      ...[...answer].slice(0, shown).map((ch, i) => {
        const cell = document.createElement('div');
        const done = i < engine.typed;
        const visible = done || open || (i === 0 && showFirstLetter);
        cell.className = 'cell' + (done ? ' done' : '') + (visible ? '' : ' blank') + (i === engine.typed && engine.playing ? ' cur' : '');
        const glyph = document.createElement('span');
        glyph.className = visible ? scriptOf(item, i) : '';
        glyph.textContent = visible ? ch : '';
        cell.append(glyph);
        return cell;
      }),
    );
    const last = engine.results.at(-1)?.outcome;
    word.classList.toggle('early', engine.phase === 'outcome' && last === 'EARLY_CLEAR');
    word.classList.toggle('fail', engine.phase === 'outcome' && !!last && FAIL_OUTCOMES.includes(last));

    for (const el of this.keys.values()) el.classList.remove('next');
    // 次のキーは、答えが見えてから教える
    const next = engine.phase === 'revealed' ? answer[engine.typed] : undefined;
    if (next) this.keys.get(next.toLowerCase())?.classList.add('next');
    this.shift?.classList.toggle('next', !!next && /[A-Z()+]/.test(next));
  }

  private callout(text: string, kind: string): void {
    const el = $('callout');
    el.textContent = text;
    el.dataset.kind = kind;
  }

  /** 毎フレーム */
  frame(): void {
    const { engine } = this;
    setText('combo', String(engine.combo));
    $('combo').style.setProperty('--heat', String(Math.min(1, engine.combo / 50)));
    setText('score', engine.score.toLocaleString());
    setText('count', `${Math.min(engine.index + 1, engine.total)}/${engine.total}`);
    setText('stageName', engine.mode.rhythm ? `STAGE ${engine.stage}` : 'WORDS');
    if (engine.lives !== null) setText('life', '♥'.repeat(engine.lives) + '♡'.repeat((engine.mode.lives ?? 0) - engine.lives));
    if (engine.totalLeftMs !== null) {
      const s = Math.ceil(engine.totalLeftMs / 1000);
      setText('time', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
      $('time').classList.toggle('time-low', s <= 10);
    }

    const left = engine.playing ? Math.max(0, engine.phaseLimitMs - engine.phaseMs) : 0;
    $('timer').dataset.phase = engine.phase;
    $('timerFill').style.transform = `scaleX(${engine.playing ? left / engine.phaseLimitMs : 0})`;
    setText('phaseName', engine.phase === 'blind' ? `答えが出るまで（今なら ×${engine.phaseMultiplier.toFixed(1)}）` : engine.phase === 'revealed' ? '答えを見て早打ち' : '');
    setText('phaseLeft', engine.playing ? (left / 1000).toFixed(1) : '');

    if (engine.mode.rhythm) {
      $('gaugeFill').style.transform = `scaleX(${engine.gauge / 100})`;
      drawLane(this.lane, engine.beatPhase, this.beat, engine.playing);
    }
  }
}

function restart(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  requestAnimationFrame(() => el.classList.add(cls));
}
