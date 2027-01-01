import type { Note } from "../score/types";
import { pitchToHz } from "./pitch";
import { sampleOf } from "./violinSamples";

export type Backing = { pitch: string; time: number; duration: number; gain: number; type: OscillatorType };

/** 다른 악기들의 합주. 악보 0초에서 시작하고, 만드는 법은 scripts/make_backing.py */
const BACKING_URL = "/audio/canon/backing.mp3";
/** 내 바이올린이 앞에 들리도록 합주는 낮춰 둔다 */
const BACKING_GAIN = 0.32;
const VIOLIN_URL = "/audio/canon/violin.mp3";
/** master를 거친 바이올린 한 음의 크기 */
const VIOLIN_GAIN = 2.2;
/** 틀린 키를 쳤을 때. 그 키의 음과 살짝 어긋난 음을 짧게 겹쳐 거슬리게 만든다. 반음 단위와 크기 */
const SOUR = [
  { shift: -0.35, gain: 0.7 },
  { shift: 0.75, gain: 0.45 },
];
const SOUR_LENGTH = 0.28;
/** 음을 끄는 동안 주는 비브라토. 초당 떨림 수와 깊이(음높이 비율) */
const VIBRATO = { rate: 5.5, depth: 0.004, delay: 0.25 };

/** 음이 끝난 뒤 사라지는 시간 상수(초). 다음 음을 치면 그 전에 끊긴다 */
const RELEASE = 0.08;

type Tracks = { backing: AudioBuffer; violin: AudioBuffer };

/**
 * 합주 녹음을 재생하고, 바이올린은 녹음에서 뽑은 음을 하나씩 낸다.
 * 시간 기준은 AudioContext.currentTime 하나만 쓴다.
 */
export class ViolinSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private playing = new Set<AudioScheduledSourceNode>();
  private tracks: Promise<Tracks> | null = null;
  /** 악보 0초에 해당하는 오디오 시각. 재생 중이 아니면 null */
  private origin: number | null = null;
  private timers: number[] = [];
  private session = 0;
  private tapToken = 0;
  private tapped: GainNode | null = null;

  private ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.25;
      this.master.connect(this.ctx.destination);
    }
    return { ctx: this.ctx, master: this.master! };
  }

  /** 합주와 바이올린 녹음을 받아 둔다. 실패하면 다음에 다시 시도한다 */
  load() {
    this.tracks ??= this.decode().catch((error) => {
      this.tracks = null;
      throw error;
    });
    return this.tracks;
  }

  private async decode(): Promise<Tracks> {
    const [backing, violin] = await Promise.all(
      [BACKING_URL, VIOLIN_URL].map(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`음원을 받지 못했어요: ${url} (${response.status})`);
        return this.ensure().ctx.decodeAudioData(await response.arrayBuffer());
      }),
    );
    return { backing, violin };
  }

  get now() {
    return this.ctx && this.origin !== null ? this.ctx.currentTime - this.origin : null;
  }

  /** 지금 스피커에서 들리는 악보 시각. 출력 지연만큼 예약 시각보다 늦다. 판정은 이 값을 쓴다 */
  get heard() {
    const now = this.now;
    return now === null ? null : now - (this.ctx!.outputLatency || this.ctx!.baseLatency || 0);
  }

  /**
   * 합주와 박 세기 소리를 예약한다. from은 시작할 악보 시각(초)이고, lead초 뒤에 그 지점이 된다.
   * 준비하는 사이에 stop이 불리면 false
   */
  async accompany(events: Backing[], lead: number, from = 0) {
    this.stop();
    const session = this.session;
    const { ctx } = this.ensure();
    const [{ backing }] = await Promise.all([this.load(), ctx.resume()]);
    if (session !== this.session) return false;
    this.origin = ctx.currentTime + lead - from;
    for (const e of events) this.pluck(e, this.origin + from + e.time);
    const source = ctx.createBufferSource();
    source.buffer = backing;
    const gain = ctx.createGain();
    gain.gain.value = BACKING_GAIN;
    source.connect(gain).connect(ctx.destination);
    source.start(this.origin + from, from);
    this.playing.add(source);
    source.onended = () => this.playing.delete(source);
    return true;
  }

  /** 오디오 시계를 멈추면 반주, 악보, 판정이 같은 지점에서 함께 멈춘다 */
  pause() {
    void this.ctx?.suspend();
  }

  resume() {
    void this.ctx?.resume();
  }

  /** 합주와 함께 악보의 바이올린을 자동으로 연주한다. from은 시작할 악보 시각(초) */
  async start(score: Note[], length: number, onEnd: () => void, from = 0) {
    if (!(await this.accompany([], 0.6, from))) return; // 오디오를 준비하는 사이에 멈춤을 누른 경우
    const { violin } = await this.load();
    for (const note of score) {
      if (note.startTime < from) continue;
      for (const s of note.sounds) this.note(violin, s.pitch, this.origin! + note.startTime + s.offset, s.duration);
    }
    this.timers.push(window.setTimeout(onEnd, (length - from + 2) * 1000));
  }

  stop() {
    this.session++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.playing.forEach((o) => o.stop());
    this.playing.clear();
    this.origin = null;
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  /** 키를 한 번 쳐서 내는 음. 길이는 악보가 정한다. 앞 음이 남아 있으면 끊고 바로 넘어간다. */
  async tap(pitch: string, duration: number) {
    const { ctx } = this.ensure();
    const token = ++this.tapToken;
    const [{ violin }] = await Promise.all([this.load(), ctx.state === "running" ? null : ctx.resume()]);
    if (token !== this.tapToken) return;
    const t = ctx.currentTime;
    this.tapped?.gain.cancelScheduledValues(t);
    this.tapped?.gain.setTargetAtTime(0, t, 0.012);
    this.tapped = this.note(violin, pitch, t, duration);
  }

  /** 다른 키를 쳤을 때의 삑사리. 친 음이 들리되 음정이 어긋난다 */
  async sour(pitch: string) {
    const { ctx } = this.ensure();
    const token = ++this.tapToken;
    const [{ violin }] = await Promise.all([this.load(), ctx.state === "running" ? null : ctx.resume()]);
    if (token !== this.tapToken) return;
    const t = ctx.currentTime;
    this.tapped?.gain.cancelScheduledValues(t);
    this.tapped?.gain.setTargetAtTime(0, t, 0.012);
    const voices = SOUR.map((v) => this.note(violin, pitch, t, SOUR_LENGTH, v));
    this.tapped = voices[0];
    // 다음 음을 치면 어긋난 쪽도 끊겨야 해서 스스로 짧게 끝나게 둔다
  }

  /** 활이 긁히는 실수음. 놓친 음이나 박자 밖 입력에 낸다. 자주 들릴 수 있어 짧고 작게 */
  async squeak() {
    const { ctx, master } = this.ensure();
    await ctx.resume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(900, t);
    osc.frequency.linearRampToValueAtTime(1300, t + 0.06);
    osc.frequency.linearRampToValueAtTime(800, t + 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 3000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(filter).connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  private pluck({ pitch, duration, gain, type }: Backing, at: number) {
    const { ctx, master } = this.ensure();
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = pitchToHz(pitch);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, at + duration);
    osc.connect(g).connect(master);
    osc.start(at);
    osc.stop(at + duration + 0.02);
    this.playing.add(osc);
    osc.onended = () => this.playing.delete(osc);
  }

  /** 바이올린 녹음에서 음 하나를 at부터 duration초 동안 낸다 */
  private note(violin: AudioBuffer, pitch: string, at: number, duration: number, { shift = 0, gain: level = 1 } = {}) {
    const { ctx, master } = this.ensure();
    const sample = sampleOf(pitch);
    const { offset } = sample;
    const rate = sample.rate * 2 ** (shift / 12);
    const end = at + duration + RELEASE * 5;
    const source = ctx.createBufferSource();
    source.buffer = violin;
    source.playbackRate.value = rate;
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = VIBRATO.rate;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.setTargetAtTime(rate * VIBRATO.depth, at + VIBRATO.delay, 0.15);
    vibrato.connect(depth).connect(source.playbackRate);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(VIOLIN_GAIN * level, at + 0.008); // 치는 순간이 또렷해야 박자가 느껴진다
    // 음 길이가 다 될 때까지 같은 크기로 끌고 그 뒤에 줄인다. 일찍 줄이면 다음 음까지 빈틈이 생긴다
    gain.gain.setTargetAtTime(0, at + duration, RELEASE);
    source.connect(gain).connect(master);
    source.start(at, offset);
    vibrato.start(at);
    for (const node of [source, vibrato]) {
      node.stop(end);
      this.playing.add(node);
      node.onended = () => this.playing.delete(node);
    }
    return gain;
  }
}
