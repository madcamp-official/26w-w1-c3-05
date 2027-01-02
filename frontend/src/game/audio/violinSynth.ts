import { APPLAUSE, type Grade } from "../curtain";
import type { Instrument } from "../instruments";
import type { Feat } from "../judgment/rules";
import type { ChartNote } from "../score/canonInC";
import type { Note } from "../score/types";
import { pitchToHz } from "./pitch";
import { CYMBAL, DRUM, PERCUSSION_URL, percussionOffset } from "./percussionSamples";
import { FLUTE_GAIN, FLUTE_URL, fluteOffset } from "./fluteSamples";
import { TIMPANI_URL, timpaniOffset } from "./timpaniSamples";
import { SOUNDS, type Sound, sampleOf } from "./violinSamples";

export type Backing = { pitch: string; time: number; duration: number; gain: number; type: OscillatorType };

/** 다른 악기들의 합주. 악보 0초에서 시작하고, 만드는 법은 scripts/make_backing.py */
const BACKING_URL = "/audio/canon/backing.mp3";
/** 내가 플루트를 불 때의 합주. 합주의 플루트를 뺐다 */
const BACKING_NO_FLUTE_URL = "/audio/canon/backing-noflute.mp3";
/**
 * 내 악기에 따른 나머지 소리의 크기. 확인용 패널의 100%.
 * backing은 합주, auto는 대신 연주해 주는 바이올린이다. 내가 치는 악기가 늘 가장 앞에 들려야 한다.
 */
const MIX: Record<Instrument, { auto: number; backing: number }> = {
  violin: { auto: 0.7, backing: 0.53 },
  flute: { auto: 0.38, backing: 0.42 },
  timpani: { auto: 0.38, backing: 0.42 },
  percussion: { auto: 0.38, backing: 0.42 },
};
/**
 * 연주 중에는 대신 내는 음을 악보보다 이만큼(초) 더 끌어, 다음 음을 치기까지의 틈을 메운다.
 * 다음 음을 치면 바로 끊는다. 다만 막 시작한 음이 사라지지 않게 AUTO_MIN초는 낸다.
 */
const AUTO_HOLD = 0.15;
const AUTO_MIN = 0.15;
/** 앞 음이 울리는 중에 다음 음을 치면 이 시간(초)에 걸쳐 겹쳐 넘긴다. 아니면 ATTACK으로 또렷하게 시작한다 */
const LEGATO_ATTACK = 0.025;
const LEGATO_RELEASE = 0.018;
const ATTACK = 0.012;
/** 틀린 키를 쳤을 때. 그 키의 음과 살짝 어긋난 음을 짧게 겹쳐 거슬리게 만든다. 반음 단위와 크기 */
const SOUR = [
  { shift: -0.35, gain: 0.7 },
  { shift: 0.75, gain: 0.45 },
];
const SOUR_LENGTH = 0.28;
/** 놓친 음의 삑 소리. 반 음 안팎으로 어긋난 두 소리가 위로 미끄러진다 */
const SQUEAK = [
  { shift: 2, bend: 4, gain: 0.35 },
  { shift: 3.4, bend: 4, gain: 0.25 },
];
const SQUEAK_LENGTH = 0.16;
/** 음을 끄는 동안 주는 비브라토. 초당 떨림 수와 깊이(음높이 비율) */
const VIBRATO = { rate: 5.5, depth: 0.004, delay: 0.25 };

/** 음이 끝난 뒤 사라지는 시간 상수(초). 길면 도·시처럼 반음 차이인 앞뒤 음이 겹쳐 탁하게 들린다 */
const RELEASE = 0.025;

/** MAX COMBO·PERFECT PLAY 자막과 함께 나는 종소리. [음, 시작(초), 크기]. 녹음 없이 여기서 만든다 */
const CHIMES: Record<Feat, [string, number, number][]> = {
  max: [["G5", 0, 0.8], ["C6", 0.14, 0.9], ["E6", 0.28, 1]],
  perfect: [
    ["C5", 0, 0.7], ["E5", 0.1, 0.7], ["G5", 0.2, 0.8], ["C6", 0.3, 0.8], ["E6", 0.4, 0.9], ["G6", 0.5, 0.9],
    ["C6", 0.8, 0.7], ["E6", 0.8, 0.7], ["G6", 0.8, 0.7], ["C7", 0.8, 0.6],
  ],
};
/** 종의 배음. [기본음의 몇 배, 크기, 사라지는 시간(초)] */
const BELL = [
  [1, 1, 1.6],
  [2.76, 0.35, 0.7],
  [5.4, 0.12, 0.3],
] as const;
const CHIME_GAIN = 0.16;

/**
 * 팀파니는 소리가 100Hz 근처에 몰려 있어 노트북 스피커에서는 거의 안 들린다.
 * 배음이 있는 중음을 키우고(mid) 둥글게 눌러(drive) 작은 스피커에서도 들리게 한다. ceiling은 가장 클 때의 크기다.
 */
const TIMPANI_TONE = { mid: { hz: 420, q: 0.6, db: 6 }, drive: 2.1, ceiling: 0.66 };
/** 누르기 전에 받아들이는 가장 큰 입력 */
const DRIVE_RANGE = 3;
/** 같은 북을 다시 치거나 롤이 끝날 때 앞 울림이 사라지는 시간 상수(초) */
const TIMPANI_DAMP = 0.05;
/** 롤의 세기. [시작, 끝] */
const ROLL_SWELL = { cresc: [0.35, 1.3], dim: [0.9, 0.15] } as const;

/** 음 하나를 치는 방법. level과 roll은 팀파니, hold는 바이올린에서 쓴다 */
export type Touch = Pick<ChartNote, "level" | "roll"> & { hold?: number };

type Tracks = { backing: AudioBuffer; backingNoFlute: AudioBuffer; flute: AudioBuffer; timpani: AudioBuffer; percussion: AudioBuffer } & Record<Sound, AudioBuffer>;

/**
 * 합주 녹음을 재생하고, 바이올린과 플루트, 팀파니는 녹음에서 뽑은 음을 하나씩 낸다.
 * 시간 기준은 AudioContext.currentTime 하나만 쓴다.
 */
export class ViolinSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private output: GainNode | null = null;
  private masterVolume = 1;
  /** 팀파니 소리를 다듬는 길의 입구 */
  private drumBus: AudioNode | null = null;
  private mine: Instrument = "violin";
  /** 바이올린 소리. 바꾸면 다음 음부터 적용된다 */
  sound: Sound = "soft";
  private playing = new Set<AudioScheduledSourceNode>();
  private tracks: Promise<Tracks> | null = null;
  /** 악보 0초에 해당하는 오디오 시각. 재생 중이 아니면 null */
  private origin: number | null = null;
  private timers: number[] = [];
  private session = 0;
  private tapToken = 0;
  private tapped: GainNode | null = null;
  /** 친 음이 줄어들기 시작하는 오디오 시각 */
  private tappedUntil = 0;
  /** 연주 중에 대신 내려고 예약한 음. at은 시작하는 오디오 시각 */
  private autos: { gain: GainNode; at: number }[] = [];
  /** 자동 연주와 합주의 음량을 한꺼번에 바꾸는 노드. 이미 예약한 소리에도 바로 적용된다 */
  private autoBus: GainNode | null = null;
  private backingBus: GainNode | null = null;
  private volume = { auto: 1, backing: 1 };

  /** 내가 치는 악기. 바이올린이 아니면 선율은 끊지 않고 끝까지 대신 연주한다 */
  get instrument() {
    return this.mine;
  }
  set instrument(instrument: Instrument) {
    this.mine = instrument;
    this.mix("auto");
    this.mix("backing");
  }

  private ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.output = this.ctx.createGain();
      this.output.gain.value = this.masterVolume;
      this.output.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.25;
      this.master.connect(this.output);
      this.autoBus = this.ctx.createGain();
      this.autoBus.gain.value = MIX[this.mine].auto * this.volume.auto;
      this.autoBus.connect(this.master);
      this.backingBus = this.ctx.createGain();
      this.backingBus.gain.value = MIX[this.mine].backing * this.volume.backing;
      this.backingBus.connect(this.output);
      this.drumBus = drumTone(this.ctx, this.output);
    }
    return { ctx: this.ctx, master: this.master! };
  }

  /** 모든 소리(연주, 합주, 박수와 효과음)의 마스터 음량. */
  setMasterVolume(ratio: number) {
    this.masterVolume = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 1;
    if (this.output && this.ctx) this.output.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
  }

  /** 자동 연주나 합주의 음량. 1이 기본값이다 */
  setVolume(part: "auto" | "backing", ratio: number) {
    this.volume[part] = ratio;
    this.mix(part);
  }

  private mix(part: "auto" | "backing") {
    const bus = part === "auto" ? this.autoBus : this.backingBus;
    bus?.gain.setTargetAtTime(MIX[this.mine][part] * this.volume[part], this.ctx!.currentTime, 0.02);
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
    const [backing, backingNoFlute, flute, timpani, percussion, soft, cc0, team] = await Promise.all(
      [BACKING_URL, BACKING_NO_FLUTE_URL, FLUTE_URL, TIMPANI_URL, PERCUSSION_URL, SOUNDS.soft.url, SOUNDS.cc0.url, SOUNDS.team.url].map(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`음원을 받지 못했어요: ${url} (${response.status})`);
        return this.ensure().ctx.decodeAudioData(await response.arrayBuffer());
      }),
    );
    return { backing, backingNoFlute, flute, timpani, percussion, soft, cc0, team };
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
   * 합주와 박 세기 소리, 대신 연주해 주는 바이올린 음(auto)을 예약한다. from은 시작할 악보 시각(초)이고, lead초 뒤에 그 지점이 된다.
   * 준비하는 사이에 stop이 불리면 false
   */
  async accompany(events: Backing[], lead: number, from = 0, auto: Note[] = []) {
    this.stop();
    const session = this.session;
    const { ctx } = this.ensure();
    const [tracks] = await Promise.all([this.load(), ctx.resume()]);
    if (session !== this.session) return false;
    this.origin = ctx.currentTime + lead - from;
    for (const e of events) this.pluck(e, this.origin + from + e.time);
    this.autos = this.schedule(tracks, auto, from, this.autoBus!, this.instrument === "violin" ? AUTO_HOLD : 0);
    const source = ctx.createBufferSource();
    source.buffer = this.instrument === "flute" ? tracks.backingNoFlute : tracks.backing;
    source.connect(this.backingBus!);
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

  /** 합주와 함께 악보의 바이올린을 자동으로 연주한다. auto는 조금 작게 낸다. from은 시작할 악보 시각(초) */
  async start(score: ChartNote[], length: number, onEnd: () => void, from = 0, auto: Note[] = []) {
    if (!(await this.accompany([], 0.6, from))) return; // 오디오를 준비하는 사이에 멈춤을 누른 경우
    const tracks = await this.load();
    if (this.instrument === "timpani") {
      for (const n of score) if (n.startTime >= from) this.strike(tracks, n.pitch, this.origin! + n.startTime, n.duration, n);
    } else if (this.instrument === "percussion") {
      for (const n of score) if (n.startTime >= from) this.hit(tracks, n.pitch, this.origin! + n.startTime, n.level);
    } else this.schedule(tracks, score, from, undefined, 0, this.instrument);
    this.schedule(tracks, auto, from, this.autoBus!); // 듣기에서는 끊을 입력이 없으니 악보 길이대로 낸다
    this.timers.push(window.setTimeout(onEnd, (length - from + 2) * 1000));
  }

  private schedule(tracks: Tracks, notes: Note[], from: number, out?: AudioNode, hold = 0, as: Instrument = "violin") {
    return notes
      .filter((note) => note.startTime >= from)
      .flatMap((note) =>
        note.sounds.map((s) => {
          const at = this.origin! + note.startTime + s.offset;
          return { at, gain: this.note(tracks, s.pitch, at, s.duration + hold, { out, as }) };
        }),
      );
  }

  /** 내 음이 나오면 끌고 있던 대신 내는 음을 끊는다. 아직 시작하지 않은 음은 건드리지 않는다 */
  private cutAutos(t: number) {
    if (this.instrument !== "violin") return;
    for (const { gain, at } of this.autos) {
      if (at > t - 0.05 || at < t - 1) continue;
      const cut = Math.max(t, at + AUTO_MIN);
      gain.gain.cancelScheduledValues(cut);
      gain.gain.setTargetAtTime(0, cut, 0.012);
    }
  }

  stop() {
    this.session++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.playing.forEach((o) => o.stop());
    this.playing.clear();
    this.autos = [];
    this.struck.clear();
    this.tappedUntil = 0;
    this.origin = null;
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  /**
   * 키를 한 번 쳐서 내는 음. 길이는 악보가 정한다. 앞 음이 남아 있으면 겹치며 바로 넘어간다.
   * hold초는 악보보다 더 끄는 시간으로, 다음 음을 조금 늦게 쳐도 끊겨 들리지 않게 한다.
   */
  async tap(pitch: string, duration: number, touch: Touch = {}) {
    const { ctx } = this.ensure();
    const token = ++this.tapToken;
    const [tracks] = await Promise.all([this.load(), ctx.state === "running" ? null : ctx.resume()]);
    // 북은 여러 개가 함께 울리므로 앞의 음을 건너뛰거나 끊지 않는다
    if (this.instrument === "timpani") return void this.strike(tracks, pitch, ctx.currentTime, duration, touch);
    if (this.instrument === "percussion") return this.hit(tracks, pitch, ctx.currentTime, touch.level);
    if (token !== this.tapToken) return;
    const t = ctx.currentTime;
    const { hold = 0 } = touch;
    const legato = t < this.tappedUntil;
    this.tapped?.gain.cancelScheduledValues(t);
    this.tapped?.gain.setTargetAtTime(0, t, legato ? LEGATO_RELEASE : 0.012);
    this.cutAutos(t);
    this.tapped = this.note(tracks, pitch, t, duration + hold, { attack: legato ? LEGATO_ATTACK : ATTACK, as: this.instrument });
    this.tappedUntil = t + duration + hold;
  }

  /** 다른 키를 쳤을 때의 삑사리. 친 음이 들리되 음정이 어긋난다 */
  async sour(pitch: string) {
    const { ctx } = this.ensure();
    const token = ++this.tapToken;
    const [tracks] = await Promise.all([this.load(), ctx.state === "running" ? null : ctx.resume()]);
    if (this.instrument === "timpani") return this.thud(tracks, pitch);
    if (this.instrument === "percussion") return this.choke(tracks, pitch);
    if (token !== this.tapToken) return;
    const t = ctx.currentTime;
    this.tapped?.gain.cancelScheduledValues(t);
    this.tapped?.gain.setTargetAtTime(0, t, 0.012);
    this.cutAutos(t);
    const voices = SOUR.map((v) => this.note(tracks, pitch, t, SOUR_LENGTH, { ...v, as: this.instrument }));
    this.tapped = voices[0];
    this.tappedUntil = t + SOUR_LENGTH;
    // 다음 음을 치면 어긋난 쪽도 끊겨야 해서 스스로 짧게 끝나게 둔다
  }

  private applause = new Map<string, Promise<AudioBuffer>>();

  /** 연주가 끝난 뒤의 박수와 함성. stop이 불리면 함께 끊긴다 */
  async applaud(grade: Grade) {
    const session = this.session;
    const { ctx } = this.ensure();
    const { sounds } = APPLAUSE[grade];
    const buffers = await Promise.all(sounds.map((s) => this.clip(`/audio/applause/${s.name}.mp3`)));
    await ctx.resume();
    if (session !== this.session) return;
    const t = ctx.currentTime;
    sounds.forEach(({ gain, at }, i) => {
      const source = ctx.createBufferSource();
      source.buffer = buffers[i];
      const level = ctx.createGain();
      level.gain.value = gain;
      source.connect(level).connect(this.output!);
      source.start(t + at);
      this.playing.add(source);
      source.onended = () => this.playing.delete(source);
    });
  }

  /** MAX COMBO·PERFECT PLAY 효과음. stop이 불리면 함께 끊긴다 */
  async fanfare(feat: Feat) {
    const session = this.session;
    const { ctx } = this.ensure();
    await ctx.resume();
    if (session !== this.session) return;
    const start = ctx.currentTime + 0.15;
    for (const [pitch, delay, level] of CHIMES[feat]) {
      for (const [ratio, part, decay] of BELL) {
        const at = start + delay;
        const osc = ctx.createOscillator();
        osc.frequency.value = pitchToHz(pitch) * ratio;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(CHIME_GAIN * level * part, at + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.001, at + decay);
        osc.connect(gain).connect(this.output!);
        osc.start(at);
        osc.stop(at + decay);
        this.playing.add(osc);
        osc.onended = () => this.playing.delete(osc);
      }
    }
  }

  private clip(url: string) {
    let clip = this.applause.get(url);
    if (!clip) {
      clip = fetch(url).then(async (response) => {
        if (!response.ok) throw new Error(`음원을 받지 못했어요: ${url} (${response.status})`);
        return this.ensure().ctx.decodeAudioData(await response.arrayBuffer());
      });
      clip.catch(() => this.applause.delete(url));
      this.applause.set(url, clip);
    }
    return clip;
  }

  /** 놓친 음이나 박자 밖 입력의 삑 소리. 지금 악기의 높은 음을 확 꺾어 낸다. 자주 들릴 수 있어 짧고 작게 */
  async squeak() {
    const { ctx } = this.ensure();
    const [tracks] = await Promise.all([this.load(), ctx.resume()]);
    const t = ctx.currentTime;
    if (this.instrument === "timpani") return this.rim(tracks);
    if (this.instrument === "percussion") return this.click(tracks);
    const high = this.instrument === "flute" ? "E5" : "A5"; // 녹음에 있는 가장 높은 음
    for (const v of SQUEAK) this.note(tracks, high, t, SQUEAK_LENGTH, { ...v, as: this.instrument });
  }

  /** 북마다 마지막으로 친 소리와 그 시각. 같은 북을 다시 치면 앞 울림을 줄인다 */
  private struck = new Map<string, { gain: GainNode; at: number }>();

  /** 팀파니를 한 번 친다. 롤은 duration 동안 굴리고, 한 번 친 소리는 저절로 사라질 때까지 울린다 */
  private strike(tracks: Tracks, pitch: string, at: number, duration: number, { level = 1, roll }: Touch = {}) {
    const offset = timpaniOffset(pitch, roll !== undefined);
    if (offset === null) return;
    const { gain, source } = this.drum(tracks, offset, at, 1);
    const volume = level;
    if (roll) {
      const [from, to] = ROLL_SWELL[roll];
      gain.gain.setValueAtTime(volume * from, at);
      gain.gain.linearRampToValueAtTime(volume * to, at + duration);
      gain.gain.setTargetAtTime(0, at + duration, TIMPANI_DAMP * 2);
      source.stop(at + duration + TIMPANI_DAMP * 12);
    } else {
      gain.gain.setValueAtTime(volume, at);
      source.stop(at + 4.5);
    }
    const before = this.struck.get(pitch);
    // 롤은 끝나는 곳이 이미 예약돼 있어 그대로 둔다
    if (before && before.at < at) before.gain.gain.setTargetAtTime(0, at, TIMPANI_DAMP);
    if (roll) this.struck.delete(pitch);
    else this.struck.set(pitch, { gain, at });
  }

  /** 틀린 북을 쳤을 때. 그 북의 음이 어긋난 채 둔탁하게 막힌다 */
  private thud(tracks: Tracks, pitch: string) {
    const t = this.ctx!.currentTime;
    for (const shift of [-0.6, 0.9]) {
      const { gain, source } = this.drum(tracks, timpaniOffset(pitch)!, t, 2 ** (shift / 12));
      gain.gain.setValueAtTime(0.6, t);
      gain.gain.setTargetAtTime(0, t + 0.08, 0.05);
      source.stop(t + 0.6);
    }
  }

  /** 놓치거나 박자 밖에서 쳤을 때. 북 테두리를 친 것처럼 짧고 마른 소리 */
  private rim(tracks: Tracks) {
    const t = this.ctx!.currentTime;
    const { gain, source } = this.drum(tracks, timpaniOffset("F3")!, t, 4.5);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.setTargetAtTime(0, t + 0.01, 0.018);
    source.stop(t + 0.2);
  }

  /** 큰북이나 심벌을 한 번 친다. 같은 것을 다시 치면 앞 울림을 줄인다 */
  private hit(tracks: Tracks, pitch: string, at: number, level = 1) {
    const offset = percussionOffset(pitch);
    if (offset === null) return;
    const { gain, source } = this.percussion(tracks, pitch, offset, at, 1);
    // 여린 구간에서도 내 소리는 반주에 묻히지 않게 한다
    gain.gain.setValueAtTime(0.4 + 0.6 * level, at);
    source.stop(at + 4);
    const before = this.struck.get(pitch);
    if (before && before.at < at) before.gain.gain.setTargetAtTime(0, at, TIMPANI_DAMP);
    this.struck.set(pitch, { gain, at });
  }

  /** 다른 키를 쳤을 때. 친 것의 소리가 손으로 잡은 것처럼 둔탁하게 막힌다 */
  private choke(tracks: Tracks, pitch: string) {
    const t = this.ctx!.currentTime;
    const { gain, source } = this.percussion(tracks, pitch, percussionOffset(pitch)!, t, pitch === CYMBAL ? 0.6 : 1.5);
    gain.gain.setValueAtTime(0.9, t);
    gain.gain.setTargetAtTime(0, t + 0.05, 0.03);
    source.stop(t + 0.35);
  }

  /** 놓치거나 박자 밖에서 쳤을 때. 채끼리 부딪친 것처럼 짧고 마른 소리 */
  private click(tracks: Tracks) {
    const t = this.ctx!.currentTime;
    const { gain, source } = this.percussion(tracks, DRUM, percussionOffset(DRUM)!, t, 5);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.setTargetAtTime(0, t + 0.01, 0.018);
    source.stop(t + 0.2);
  }

  /** 큰북은 팀파니처럼 작은 스피커에서도 들리게 다듬는 길을 거친다 */
  private percussion(tracks: Tracks, pitch: string, offset: number, at: number, rate: number) {
    return this.sample(tracks.percussion, pitch === DRUM ? this.drumBus! : this.ctx!.destination, offset, at, rate);
  }

  private drum(tracks: Tracks, offset: number, at: number, rate: number) {
    return this.sample(tracks.timpani, this.drumBus!, offset, at, rate);
  }

  private sample(buffer: AudioBuffer, out: AudioNode, offset: number, at: number, rate: number) {
    const { ctx } = this.ensure();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    source.connect(gain).connect(out);
    source.start(at, offset);
    this.playing.add(source);
    source.onended = () => this.playing.delete(source);
    return { source, gain };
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

  /** 바이올린이나 플루트 녹음에서 음 하나를 어디서 어떻게 틀지 */
  private voice(tracks: Tracks, pitch: string, as: Instrument) {
    // 플루트 녹음은 비브라토가 들어 있고, 바이올린이 내 주는 음 높이까지는 담고 있지 않다
    if (as === "flute") return { buffer: tracks.flute, offset: fluteOffset(pitch)!, rate: 1, volume: FLUTE_GAIN, vibrato: false };
    const { gain: volume, vibrato } = SOUNDS[this.sound];
    return { buffer: tracks[this.sound], ...sampleOf(this.sound, pitch), volume, vibrato };
  }

  /** 녹음에서 음 하나를 at부터 duration초 동안 낸다. as가 없으면 바이올린 */
  private note(tracks: Tracks, pitch: string, at: number, duration: number, { shift = 0, bend = 0, gain: level = 1, attack = ATTACK, out = undefined as AudioNode | undefined, as = "violin" as Instrument } = {}) {
    const { ctx, master } = this.ensure();
    const sample = this.voice(tracks, pitch, as);
    const { offset, volume, vibrato: addVibrato } = sample;
    const rate = sample.rate * 2 ** (shift / 12);
    const end = at + duration + RELEASE * 5;
    const source = ctx.createBufferSource();
    source.buffer = sample.buffer;
    source.playbackRate.setValueAtTime(rate, at);
    if (bend) source.playbackRate.linearRampToValueAtTime(rate * 2 ** (bend / 12), at + duration);
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = VIBRATO.rate;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.setTargetAtTime(addVibrato ? rate * VIBRATO.depth : 0, at + VIBRATO.delay, 0.15);
    vibrato.connect(depth).connect(source.playbackRate);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume * level, at + attack); // 치는 순간이 또렷해야 박자가 느껴진다
    // 음 길이가 다 될 때까지 같은 크기로 끌고 그 뒤에 줄인다. 일찍 줄이면 다음 음까지 빈틈이 생긴다
    gain.gain.setTargetAtTime(0, at + duration, RELEASE);
    source.connect(gain).connect(out ?? master);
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

/** 팀파니의 중음을 키우고 큰 소리를 둥글게 누른다. 지연이 없는 방법만 쓴다 */
function drumTone(ctx: AudioContext, output: AudioNode): AudioNode {
  const { mid, drive, ceiling } = TIMPANI_TONE;
  const body = ctx.createBiquadFilter();
  body.type = "peaking";
  body.frequency.value = mid.hz;
  body.Q.value = mid.q;
  body.gain.value = mid.db;
  const fit = ctx.createGain();
  fit.gain.value = 1 / DRIVE_RANGE;
  const press = ctx.createWaveShaper();
  press.curve = Float32Array.from({ length: 2049 }, (_, i) => ceiling * Math.tanh(drive * DRIVE_RANGE * (i / 1024 - 1)));
  body.connect(fit).connect(press).connect(output);
  return body;
}
