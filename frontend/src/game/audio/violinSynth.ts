import { CHARTS, type ChartNote } from "../score/canon";
import { pickSource, stretch, subtract } from "./samples";

const TRACKS = { all: "/audio/canon-v1/all.mp3", backing: "/audio/canon-v1/no-violin.mp3" };

/** 내 바이올린은 녹음보다 키우고 나머지 악기는 낮춘다 */
const VIOLIN_GAIN = 2;
const BACKING_GAIN = 0.55;

/** 음이 끝난 뒤 사라지는 시간 상수(초). 다음 음을 치면 그 전에 끊긴다 */
const RELEASE = 0.08;
const ATTACK = 0.008;

type Stems = { backing: AudioBuffer; violin: AudioBuffer };

/**
 * 녹음 합주를 재생하고, 녹음에서 분리한 바이올린을 키를 칠 때마다 음 하나씩 낸다.
 * 시간 기준은 AudioContext.currentTime 하나만 쓴다.
 */
export class ViolinSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private playing = new Set<AudioScheduledSourceNode>();
  private stems: Promise<Stems> | null = null;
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
      this.master.gain.value = 1.4;
      // 키운 바이올린이 겹쳐도 소리가 깨지지 않게 막는다
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      this.master.connect(limiter).connect(this.ctx.destination);
    }
    return { ctx: this.ctx, master: this.master! };
  }

  /** 녹음을 받아 바이올린 성부를 분리한다. 한 번만 하고, 실패하면 다음에 다시 시도한다 */
  load() {
    this.stems ??= this.decode().catch((error) => {
      this.stems = null;
      throw error;
    });
    return this.stems;
  }

  private async decode(): Promise<Stems> {
    const { ctx } = this.ensure();
    const [all, backing] = await Promise.all(
      [TRACKS.all, TRACKS.backing].map(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`음원을 받지 못했어요: ${url} (${response.status})`);
        return ctx.decodeAudioData(await response.arrayBuffer());
      }),
    );
    const violin = ctx.createBuffer(all.numberOfChannels, all.length, all.sampleRate);
    for (let c = 0; c < all.numberOfChannels; c++) violin.getChannelData(c).set(subtract(all.getChannelData(c), backing.getChannelData(c)));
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

  /** 바이올린을 뺀 합주를 예약한다. lead초 뒤가 악보 0초다. 준비하는 사이에 stop이 불리면 false */
  async accompany(lead: number) {
    this.stop();
    const session = this.session;
    const { ctx } = this.ensure();
    const [{ backing }] = await Promise.all([this.load(), ctx.resume()]);
    if (session !== this.session) return false;
    this.origin = ctx.currentTime + lead;
    this.play(backing, this.origin, BACKING_GAIN);
    return true;
  }

  /** 오디오 시계를 멈추면 반주, 악보, 판정이 같은 지점에서 함께 멈춘다 */
  pause() {
    void this.ctx?.suspend();
  }

  resume() {
    void this.ctx?.resume();
  }

  /** 합주와 함께 악보의 바이올린을 자동으로 연주한다 */
  async start(score: ChartNote[], length: number, onEnd: () => void) {
    if (!(await this.accompany(0.6))) return; // 오디오를 준비하는 사이에 멈춤을 누른 경우
    const { violin } = await this.load();
    for (const note of score) this.note(violin, note.pitch, this.origin! + note.startTime, note.duration, note.startTime);
    const { ctx } = this.ensure();
    this.timers.push(window.setTimeout(onEnd, (this.origin! + length - ctx.currentTime + 1.4) * 1000));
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

  /** 키를 한 번 쳐서 내는 음. 길이는 악보가 정한다. 앞 음이 남아 있으면 끊고 바로 넘어간다. at은 그 음표의 악보 시각 */
  async tap(pitch: string, duration: number, at = 0) {
    const { ctx } = this.ensure();
    const token = ++this.tapToken;
    const [{ violin }] = await Promise.all([this.load(), ctx.state === "running" ? null : ctx.resume()]);
    if (token !== this.tapToken) return;
    const t = ctx.currentTime;
    this.tapped?.gain.cancelScheduledValues(t);
    this.tapped?.gain.setTargetAtTime(0, t, 0.012);
    this.tapped = this.note(violin, pitch, t, duration, at);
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
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  private play(buffer: AudioBuffer, at: number, gain: number) {
    const { ctx, master } = this.ensure();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = gain;
    source.connect(g).connect(master);
    source.start(at);
    this.playing.add(source);
    source.onended = () => this.playing.delete(source);
    return g;
  }

  /** 분리한 바이올린에서 음 하나를 잘라 낸다 */
  private note(violin: AudioBuffer, pitch: string, at: number, duration: number, scoreTime: number) {
    const { ctx } = this.ensure();
    const recorded = pickSource(CHARTS.hard, pitch, duration, scoreTime);
    if (!recorded) return null;
    const rate = violin.sampleRate;
    const want = Math.ceil((duration + RELEASE * 5) * rate);
    // 녹음에서 쓸 수 있는 길이. 그 뒤는 다음 음이라 잘라 낸다
    const have = Math.floor(recorded.duration * rate);
    const clip = ctx.createBuffer(violin.numberOfChannels, want, rate);
    for (let c = 0; c < violin.numberOfChannels; c++) {
      clip.getChannelData(c).set(stretch(violin.getChannelData(c), Math.floor(recorded.startTime * rate), have, want, rate));
    }
    const gain = this.play(clip, at, 0);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(VIOLIN_GAIN, at + ATTACK);
    // 음 길이가 다 될 때까지 같은 크기로 끌고 그 뒤에 줄인다. 일찍 줄이면 다음 음까지 빈틈이 생긴다
    gain.gain.setTargetAtTime(0, at + duration, RELEASE);
    return gain;
  }
}
