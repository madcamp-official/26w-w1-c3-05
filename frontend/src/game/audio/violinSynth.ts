import type { Note } from "../score/types";

const SEMITONE: Record<string, number> = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };

export function pitchToHz(pitch: string) {
  const m = /^([A-G]#?)(\d)$/.exec(pitch);
  if (!m) throw new Error(`잘못된 음이름: ${pitch}`);
  return 440 * 2 ** ((SEMITONE[m[1]] + 12 * (Number(m[2]) + 1) - 69) / 12);
}

/**
 * 싱크 확인용 임시 음색. 실제 악기 음원(Tone.js)이 정해지면 이 클래스만 교체한다.
 * 시간 기준은 AudioContext.currentTime 하나만 쓴다.
 */
export class ViolinSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private playing = new Set<OscillatorNode>();
  /** 악보 0초에 해당하는 오디오 시각. 재생 중이 아니면 null */
  private origin: number | null = null;
  private timers: number[] = [];
  private session = 0;
  private holdToken = 0;
  private held: { osc: OscillatorNode; vib: OscillatorNode; gain: GainNode; at: number } | null = null;

  private ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.25;
      this.master.connect(this.ctx.destination);
    }
    return { ctx: this.ctx, master: this.master! };
  }

  get now() {
    return this.ctx && this.origin !== null ? this.ctx.currentTime - this.origin : null;
  }

  async start(score: Note[], length: number, onLoop: () => void) {
    this.stop();
    const session = this.session;
    const { ctx } = this.ensure();
    await ctx.resume();
    if (session !== this.session) return; // 오디오를 준비하는 사이에 멈춤을 누른 경우
    this.origin = ctx.currentTime + 0.6;
    for (const note of score) {
      for (const s of note.sounds) this.voice(s.pitch, this.origin + note.startTime + s.offset, s.duration);
    }
    this.timers.push(window.setTimeout(onLoop, (length + 1.4) * 1000));
  }

  stop() {
    this.session++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.playing.forEach((o) => o.stop());
    this.playing.clear();
    this.origin = null;
  }

  /** 키를 누르는 동안 이어지는 음. 한 번에 한 음만 낸다. */
  async hold(pitch: string) {
    const { ctx, master } = this.ensure();
    this.release();
    const token = ++this.holdToken;
    await ctx.resume();
    if (token !== this.holdToken) return; // 소리를 준비하는 사이에 키를 뗀 경우
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = pitchToHz(pitch);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t + 0.25);
    depth.gain.linearRampToValueAtTime(osc.frequency.value * 0.006, t + 0.6);
    vib.connect(depth).connect(osc.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 3200;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.75, t + 0.035);
    osc.connect(filter).connect(gain).connect(master);
    osc.start(t);
    vib.start(t);
    this.held = { osc, vib, gain, at: t };
  }

  release() {
    this.holdToken++;
    if (!this.held || !this.ctx) return;
    const { osc, vib, gain, at } = this.held;
    const t = Math.max(this.ctx.currentTime, at + 0.16);
    gain.gain.cancelScheduledValues(Math.max(t, at + 0.035));
    gain.gain.setValueAtTime(0.75, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.09);
    osc.stop(t + 0.1);
    vib.stop(t + 0.1);
    this.held = null;
  }

  /** 활이 긁히는 실수음 */
  async squeak() {
    const { ctx, master } = this.ensure();
    await ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(900, t);
    osc.frequency.linearRampToValueAtTime(1350, t + 0.08);
    osc.frequency.linearRampToValueAtTime(700, t + 0.32);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  private voice(pitch: string, at: number, duration: number) {
    const { ctx, master } = this.ensure();
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = pitchToHz(pitch);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(osc.frequency.value * 0.006, at + Math.min(0.4, duration));
    vib.connect(depth).connect(osc.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.5, at + 0.06);
    g.gain.setValueAtTime(0.5, Math.max(at + 0.06, at + duration - 0.06));
    g.gain.linearRampToValueAtTime(0, at + duration + 0.04);
    osc.connect(filter).connect(g).connect(master);
    for (const o of [osc, vib]) {
      o.start(at);
      o.stop(at + duration + 0.05);
      this.playing.add(o);
      o.onended = () => this.playing.delete(o);
    }
  }
}
