/** 短い合成音と、単語の読み上げ */
import { subjectOf } from '../subjects';
import type { WordItem } from '../types';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.6;
let keyLevel = 1;

export function setVolume(enabled: boolean, percent: number, keyPercent: number): void {
  keyLevel = keyPercent / 50; // 50 が標準、100 でその2倍
  volume = enabled ? percent / 100 : 0;
  if (master) master.gain.value = volume;
}

/** ブラウザの決まりで、最初のクリックや打鍵のあとに呼ぶ */
export function unlock(): void {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number): void {
  if (!ctx || !master || volume === 0) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

let noise: AudioBuffer | null = null;

/** キーを押し込んだ音。高い「カチッ」（雑音）と低い「コトッ」（底打ち）を重ねる */
function keyPress(big: boolean): void {
  if (!ctx || !master || volume === 0 || keyLevel === 0) return;
  if (!noise) {
    noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.03), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // 毎回少しだけ変えて、機械的な繰り返しに聞こえないようにする
  const vary = 0.92 + Math.random() * 0.16;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = noise;
  band.type = 'bandpass';
  band.frequency.value = (big ? 1700 : 2600) * vary;
  band.Q.value = 0.9;
  g.gain.setValueAtTime(0.32 * keyLevel, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
  src.connect(band).connect(g).connect(master);
  src.start(t);
  tone((big ? 150 : 210) * vary, big ? 0.06 : 0.045, 'sine', 0.34 * keyLevel, 0, (big ? 70 : 95) * vary);
}

// 打つごとに上がる音階（ペンタトニック）
const SCALE = [0, 2, 4, 7, 9];
const pitch = (i: number) => 440 * 2 ** ((SCALE[i % 5] + 12 * Math.floor(i / 5)) / 12);

export const sfx = {
  /** 正誤に関係なく、押すたびに鳴らす。big は Space などの大きいキー */
  key(big = false) {
    keyPress(big);
  },
  hit(index: number, perfect: boolean) {
    tone(pitch(Math.min(index, 13)), 0.09, 'triangle', 0.17); // 打鍵音が埋もれない大きさにする
    if (perfect) tone(pitch(Math.min(index, 13)) * 2, 0.12, 'sine', 0.14);
  },
  miss() {
    tone(130, 0.14, 'sawtooth', 0.16, 0, 80);
  },
  clear() {
    [0, 4, 7].forEach((s, i) => tone(523 * 2 ** (s / 12), 0.16, 'triangle', 0.24, i * 0.05));
  },
  early() {
    [0, 4, 7, 12, 16].forEach((s, i) => tone(523 * 2 ** (s / 12), 0.24, 'square', 0.11, i * 0.055));
  },
  reveal() {
    tone(900, 0.2, 'sine', 0.18, 0, 380);
  },
  fail() {
    tone(220, 0.35, 'triangle', 0.26, 0, 110);
  },
  life(up: boolean) {
    if (up) tone(660, 0.25, 'sine', 0.22, 0, 1320);
    else tone(180, 0.4, 'square', 0.14, 0, 60);
  },
  beat() {
    tone(1200, 0.025, 'sine', 0.06);
  },
  finish() {
    [0, 5, 9, 12].forEach((s, i) => tone(392 * 2 ** (s / 12), 0.4, 'triangle', 0.22, i * 0.12));
  },
};

/**
 * 英単語は英語、ほかは日本語で読む。化学は物質名。かなの教材は、答えが見えるまでは問題文を読む。
 * 声がなければ public/audio/<id>.mp3 を鳴らす
 */
export function speak(item: WordItem, open: boolean): void {
  if (volume === 0) return;
  const subject = subjectOf(item.level);
  const lang = subject === 'english' ? 'en-US' : 'ja-JP';
  const text = subject === 'english' ? item.word : subject === 'chemistry' || !open ? item.meaningJa : item.kana!;
  const synth = window.speechSynthesis;
  const voices = synth?.getVoices().filter((v) => v.lang.replace('_', '-').startsWith(lang.slice(0, 2))) ?? [];
  if (voices.length) {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voices.find((v) => v.lang.replace('_', '-') === lang) ?? voices[0];
    u.lang = u.voice.lang;
    u.volume = volume;
    synth.cancel();
    synth.speak(u);
    return;
  }
  const audio = new Audio(`./audio/${item.id}.mp3`);
  audio.volume = volume;
  audio.play().catch(() => console.warn('音声が見つかりません', item.id));
}
// 声の一覧は遅れて届くので、先に一度呼んで読み込ませる
window.speechSynthesis?.getVoices();
