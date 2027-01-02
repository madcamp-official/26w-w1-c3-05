import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Mark } from "../components/ScoreSheet";
import type { Touch, ViolinSynth } from "./audio/violinSynth";
import { Judge } from "./judgment/judge";
import { INSTRUMENTS, type Instrument } from "./instruments";
import { type Difficulty, type Feat, type Judgment, type JudgmentEvent, RULES, START_GAUGE } from "./judgment/rules";
import type { Live } from "./scene/Ensemble";
import { type Fingering, fingeringOf } from "./scene/rig/bowing";
import { FIN_LEAD } from "./curtain";
import { COUNT_IN, countIn } from "./score/backing";
import { BAR_COUNT, BEAT, CHART_LENGTH } from "./score/canonInC";
import { FREE_DURATION, keyNoteOf } from "./score/keys";
import type { NoteKey } from "./score/types";

export type Status = "idle" | "listening" | "playing" | "paused" | "over" | "clear";

export type Board = {
  score: number;
  combo: number;
  maxCombo: number;
  counts: Record<Judgment, number>;
  /** 곡 처음부터 끝까지 친 판의 MAX COMBO·PERFECT PLAY */
  feat: Feat | null;
  /** 저장 API에 전달할 발생 순서의 판정 이벤트 (EXTRA 포함). */
  judgments: readonly JudgmentEvent[];
  extraHits: number;
  /** 마지막 판정. id가 바뀔 때마다 다시 띄운다 */
  last: { judgment: JudgmentEvent; id: number; note: JudgedNote | null; pressed: NoteKey | null } | null;
};

/** 판정 표시를 붙일 음표. 박자 밖 입력처럼 대상 음표가 없으면 null */
export type JudgedNote = { noteId: number; key: string };

const EMPTY: Board = { score: 0, combo: 0, maxCombo: 0, counts: { PERFECT: 0, GREAT: 0, GOOD: 0, WRONG: 0, MISS: 0 }, judgments: [], extraHits: 0, feat: null, last: null };
const WRONG_DURATION = 0.3;
const INPUT_GRACE = 0.05;
/** 대신 내는 음에 넘길 때 겹치는 시간과, 늦게 쳐도 내 음이 내는 가장 짧은 길이(초) */
const OVERLAP = 0.03;
const MIN_HAND_OFF = 0.15;
/** 다음 음도 내가 칠 때, 친 음을 악보보다 더 끄는 시간(초). 빠른 구간에서 조금 늦게 쳐도 이어진다 */
const LEGATO_HOLD = 0.2;

type Options = {
  instrument: Instrument;
  synth: ViolinSynth;
  live: RefObject<Live>;
  setGauge: (gauge: number) => void;
  /** 연습이면 틀려도 공연이 끝나지 않는다 */
  practice?: boolean;
};

/** 공연 한 번의 흐름: 반주 시작, 키 입력 판정, 일시정지, 종료. */
export function usePerformance({ instrument, synth, live, setGauge, practice = false }: Options) {
  const [status, setStatus] = useState<Status>("idle");
  const [level, setLevel] = useState<Difficulty>("normal");
  const { keys, chartOf, autoNotesOf } = INSTRUMENTS[instrument];
  const chart = chartOf(level);
  const [board, setBoard] = useState<Board>(EMPTY);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  /** 마지막 음까지 판정이 끝나고 곡이 거의 다 끝났는지. fin.을 띄운다 */
  const [finale, setFinale] = useState(false);
  /** 테스트용 시작 마디. 1이면 곡 처음 */
  const [fromBar, setFromBar] = useState(1);
  const from = (fromBar - 1) * 4 * BEAT;
  /** 연습 모드와 테스트용: 켜면 인내심이 1 아래로 내려가지 않는다 */
  const [endless, setEndless] = useState(practice);
  /** 이번 연주에서 판정하는 첫 음표. 그 앞의 음표는 건너뛴다 */
  const first = useRef(0);
  const judge = useRef<Judge | null>(null);
  /** 곡 처음부터, 인내심이 바닥날 수 있는 실전 규칙으로 치는 판인지. 아니면 기록으로 저장하지 않는다 */
  const [official, setOfficial] = useState(false);
  const state = useRef(status);
  const lastId = useRef(0);

  const change = useCallback((next: Status) => {
    state.current = next;
    setStatus(next);
    if (next !== "playing") setCountdown(null);
  }, []);

  const report = useCallback(
    (last: JudgmentEvent, index = -1, pressed: NoteKey | null = null) => {
      const j = judge.current!;
      const judged = chart[first.current + index];
      const note = index >= 0 && judged?.key ? { noteId: judged.noteId, key: judged.key } : null;
      setBoard({ score: j.score, combo: j.combo, maxCombo: j.maxCombo, counts: { ...j.counts }, judgments: [...j.judgments], extraHits: j.extraHits, feat: first.current === 0 ? j.feat : null, last: { judgment: last, id: ++lastId.current, note, pressed } });
      live.current.gauge = j.gauge;
      setGauge(j.gauge);
    },
    [chart, live, setGauge],
  );

  const reset = useCallback(() => {
    judge.current = null;
    first.current = 0;
    setBoard(EMPTY);
    setProgress(0);
    setFinale(false);
    live.current.gauge = START_GAUGE;
    live.current.manual = null;
    live.current.blow = null;
    live.current.hits = [];
    setGauge(START_GAUGE);
  }, [live, setGauge]);

  const stop = useCallback(() => {
    synth.stop();
    reset();
    change("idle");
  }, [synth, reset, change]);

  const [failed, setFailed] = useState(false);

  // 연주 중에 켜고 꺼도 바로 적용한다
  useEffect(() => {
    if (judge.current) judge.current.floor = endless ? 1 : 0;
    if (endless) setOfficial(false);
  }, [endless]);

  // 악기를 바꾸면 듣던 것을 멈추고 처음 상태로 돌아간다
  const current = useRef(instrument);
  useEffect(() => {
    synth.instrument = instrument;
    if (current.current === instrument) return;
    current.current = instrument;
    stop();
  }, [synth, instrument, stop]);

  // 합주 녹음을 미리 받아 둔다
  useEffect(() => {
    synth.load().catch(console.error);
  }, [synth]);

  const unplayable = useCallback(
    (error: unknown) => {
      console.error(error);
      setFailed(true);
      change("idle");
    },
    [change],
  );

  const start = useCallback(() => {
    reset();
    first.current = chart.findIndex((n) => n.measure >= fromBar);
    judge.current = new Judge(chart.slice(first.current), RULES[level]);
    judge.current.floor = endless ? 1 : 0;
    setOfficial(fromBar === 1 && !endless);
    setFailed(false);
    change("playing");
    synth.accompany(countIn, COUNT_IN * BEAT + 0.15, from, autoNotesOf(level)).catch(unplayable);
  }, [synth, chart, autoNotesOf, level, endless, fromBar, from, reset, change, unplayable]);

  const listen = useCallback(() => {
    reset();
    setFailed(false);
    change("listening");
    synth.start(chart, CHART_LENGTH, () => change("idle"), from, autoNotesOf(level)).catch(unplayable);
  }, [synth, chart, autoNotesOf, level, from, reset, change, unplayable]);

  const pause = useCallback(() => {
    if (state.current !== "playing") return;
    synth.pause();
    change("paused");
  }, [synth, change]);

  const resume = useCallback(() => {
    if (state.current !== "paused") return;
    synth.resume();
    change("playing");
  }, [synth, change]);

  const over = useCallback(() => {
    synth.stop();
    void synth.squeak();
    change("over");
  }, [synth, change]);

  // 지나간 음표를 MISS로 넘기고, 게임 오버와 곡 끝을 확인한다
  useEffect(() => {
    if (status !== "playing") return;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const t = synth.heard;
      const j = judge.current;
      if (t === null || !j) return;
      setCountdown(t < from ? Math.min(COUNT_IN, Math.ceil((from - t) / BEAT)) : null);
      setProgress(Math.round(Math.min(1, Math.max(0, t / CHART_LENGTH)) * 100));
      // 눌렀지만 아직 처리되지 않은 키가 MISS에 밀리지 않게 조금 기다린다
      const missed = j.advance(t - INPUT_GRACE) > 0;
      if (missed) report("MISS", j.results.lastIndexOf("MISS"));
      // 게임 오버 때는 over가 소리를 낸다
      if (j.over) over();
      else {
        if (missed) void synth.squeak();
        if (j.done && t >= CHART_LENGTH - FIN_LEAD) setFinale(true);
        if (j.done && t >= CHART_LENGTH) change("clear");
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [status, synth, from, report, over, change]);

  // 다른 창으로 가면 멈춰 둔다
  useEffect(() => {
    window.addEventListener("blur", pause);
    return () => window.removeEventListener("blur", pause);
  }, [pause]);

  /** 연주 키를 한 번 쳤다. delay는 키를 누른 뒤 처리하기까지 흐른 시간(초) */
  const press = useCallback(
    (code: string, delay: number) => {
      const key = keyNoteOf(code, keys);
      if (!key || state.current === "paused" || live.current.gauge <= 0) return;
      /** 내 손 움직임 */
      const move = (pitch: string, duration: number, fingering?: Fingering, roll = false) => {
        const at = live.current.clock;
        if (instrument === "violin") live.current.manual = { fingering: fingering ?? fingeringOf(pitch), at, duration };
        else if (instrument === "flute") live.current.blow = { pitch, at, duration };
        else {
          const drum = keys.findIndex((k) => k.pitch === pitch);
          live.current.hits = Object.assign([...live.current.hits], { [drum]: { drum, at, duration, roll } });
        }
      };
      const sound = (pitch: string, duration: number, fingering?: Fingering, touch?: Touch) => {
        move(pitch, duration, fingering, touch?.roll !== undefined);
        void synth.tap(pitch, duration, touch);
      };
      const heard = synth.heard;
      const j = state.current === "playing" && heard !== null ? judge.current : null;
      const before = j?.judgments.length ?? 0;
      const hit = j && heard !== null ? j.press(key.key, heard - delay) : null;
      // press()가 먼저 지난 음표를 MISS 처리하다가 종료하면 hit는 null일 수 있다.
      // 이 경우에도 마지막 판정과 기록 배열을 결과 상태에 반영한다.
      if (!hit) {
        if (j && j.judgments.length !== before) report("MISS", j.results.lastIndexOf("MISS"));
        if (j?.over) {
          over();
          return;
        }
        if (j?.done) return;
        // 곡 시작 전/연주 외에는 자유롭게 소리를 낸다.
        if (state.current !== "listening") sound(key.pitch, FREE_DURATION, key.fingering);
        return;
      }
      if (hit.judgment === "WRONG" || hit.judgment === "EXTRA") {
        move(key.pitch, WRONG_DURATION, key.fingering);
        live.current.glanceUntil = live.current.clock + 1.6;
        if (hit.judgment === "WRONG") synth.sour(key.pitch).catch(console.error);
        else void synth.squeak();
      } else {
        // 같은 D 키라도 악보에 적힌 높이의 미가 난다
        const note = chart[first.current + hit.index];
        const written = note.sounds[0].duration;
        // 뒤 음을 대신 내주는 자리면 그 음이 시작하는 순간까지 끌어 빈틈 없이 넘긴다
        const handOff = written < note.duration ? note.startTime + written - synth.now! : null;
        // 아니면, 조금 일찍 쳤을 때 그만큼 더 끌어서 악보의 음이 끝나는 곳까지 닿게 한다
        if (handOff === null) sound(note.pitch, written + Math.max(0, -hit.offset), undefined, { level: note.level, roll: note.roll, hold: LEGATO_HOLD });
        else sound(note.pitch, Math.max(MIN_HAND_OFF, handOff + OVERLAP));
      }
      report(hit.judgment, hit.judgment === "EXTRA" ? -1 : hit.index, key.key);
      if (judge.current!.over) over();
    },
    [synth, instrument, keys, chart, live, report, over],
  );

  /** 악보에서 음표를 칠할 색 */
  const markOf = useCallback((noteId: number, time: number | null): Mark => {
    if (state.current === "listening") return time !== null && chart[noteId].startTime >= from && chart[noteId].startTime <= time ? "hit" : null;
    const result = judge.current?.results[noteId - first.current];
    if (!result) return null;
    return result === "WRONG" || result === "MISS" ? "fail" : "hit";
  }, [chart, from]);

  return { status, official, failed, chart, level, setLevel, fromBar, setFromBar, barCount: BAR_COUNT, from, endless, setEndless, board, countdown, progress, finale, start, listen, stop, pause, resume, press, markOf };
}
