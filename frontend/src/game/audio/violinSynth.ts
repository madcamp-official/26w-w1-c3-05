import type { Note } from "../score/types";

const SEMITONE: Record<string, number> = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };

export function pitchToHz(pitch: string) {
  const m = /^([A-G]#?)(\d)$/.exec(pitch);
  if (!m) throw new Error(`잘못된 음이름: ${pitch}`);
  return 440 * 2 ** ((SEMITONE[m[1]] + 12 * (Number(m[2]) + 1) - 69) / 12);
}

export type Backing = { pitch: string; time: number; duration: number; gain: number; type: OscillatorType };

/** 다른 악기들의 합주. 악보 0초에서 시작하고, 만드는 법은 scripts/make_backing.py */
const BACKING_URL = "/audio/canon/backing.mp3";
/** 내 바이올린이 앞에 들리도록 합주는 낮춰 둔다 */
const BACKING_GAIN = 0.32;

/** 음이 끝난 뒤 사라지는 시간 상수(초). 다음 음을 치면 그 전에 끊긴다 */
const RELEASE = 0.08;

/**
 * 싱크 확인용 임시 음색. 실제 악기 음원(Tone.js)이 정해지면 이 클래스만 교체한다.
 * 시간 기준은 AudioContext.currentTime 하나만 쓴다.
 */
export class ViolinSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private playing = new Set<AudioScheduledSourceNode>();
  private backingTrack: Promise<AudioBuffer> | null = null;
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

  /** 합주 녹음을 받아 둔다. 실패하면 다음에 다시 시도한다 */
  load() {
    this.backingTrack ??= this.decode().catch((error) => {
      this.backingTrack = null;
      throw error;
    });
    return this.backingTrack;
  }

  private async decode() {
    const response = await fetch(BACKING_URL);
    if (!response.ok) throw new Error(`음원을 받지 못했어요: ${BACKING_URL} (${response.status})`);
    return this.ensure().ctx.decodeAudioData(await response.arrayBuffer());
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
    const [track] = await Promise.all([this.load(), ctx.resume()]);
    if (session !== this.session) return false;
    this.origin = ctx.currentTime + lead - from;
    for (const e of events) this.pluck(e, this.origin + from + e.time);
    const source = ctx.createBufferSource();
    source.buffer = track;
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
    for (const note of score) {
      if (note.startTime < from) continue;
      for (const s of note.sounds) this.voice(s.pitch, this.origin! + note.startTime + s.offset, s.duration);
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
    const { ctx, master } = this.ensure();
    const token = ++this.tapToken;
    if (ctx.state !== "running") await ctx.resume();
    if (token !== this.tapToken) return;
    const t = ctx.currentTime;
    this.tapped?.gain.cancelScheduledValues(t);
    this.tapped?.gain.setTargetAtTime(0, t, 0.012);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.95, t + 0.012); // 치는 순간이 또렷해야 박자가 느껴진다
    gain.gain.setTargetAtTime(0.55, t + 0.012, 0.07);
    // 음 길이가 다 될 때까지 같은 크기로 끌고 그 뒤에 줄인다. 일찍 줄이면 다음 음까지 빈틈이 생긴다
    gain.gain.setTargetAtTime(0, t + duration, RELEASE);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(5200, t);
    filter.frequency.setTargetAtTime(2800, t, 0.06);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = pitchToHz(pitch);
    osc.connect(filter).connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + duration + RELEASE * 6);
    this.tapped = gain;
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
