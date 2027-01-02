import { RankingInvite } from "../account/RankingInvite";
import type { Account } from "../account/useAccount";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { type RefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MathUtils, Object3D, type PerspectiveCamera, Vector3 } from "three";
import { BandNotes } from "../components/BandNotes";
import { Directions } from "../components/Directions";
import { FallingNotes } from "../components/FallingNotes";
import { Hud } from "../components/Hud";
import { Judgment } from "../components/Judgment";
import { Result } from "../components/Result";
import { ScoreSheet } from "../components/ScoreSheet";
import { Surtitle } from "../components/Surtitle";
import { SOUNDS, type Sound } from "../game/audio/violinSamples";
import { ViolinSynth } from "../game/audio/violinSynth";
import { APPLAUSE, FIN_SECONDS, type Grade, RESULT_DELAY, starersOf } from "../game/curtain";
import { INSTRUMENTS, type Instrument } from "../game/instruments";
import { type Difficulty, FEATS, type Feat, RULES, gradeOf } from "../game/judgment/rules";
import { type Live, Me, MyFlute, MyPercussion, MyTimpani, Musician } from "../game/scene/Ensemble";
import { CONDUCTOR, MY_EYE, OTHER_SEATS, violinSeats } from "../game/scene/layout";
import { Hall } from "../game/scene/props/Hall";
import { MOOD_LABEL, moodOf } from "../game/scene/rig/gaze";
import { codeOf, keyNoteOf } from "../game/score/keys";
import { type Board, usePerformance } from "../game/usePerformance";
import { useSaveResult } from "../game/useSaveResult";
import "../theme.css";
import "./ScenePrototype.css";

type Vec3 = [number, number, number];
type View = "seat" | "conductor" | "top" | "violin";
const VIEWS: Record<View, { label: string; at: Vec3; to: Vec3; fov: number }> = {
  seat: { label: "내 자리", at: MY_EYE, to: [0, 1.34, 4], fov: 52 },
  conductor: { label: "지휘자", at: [0, 1.95, CONDUCTOR[2] + 0.6], to: [0, 0.95, 1.6], fov: 72 },
  top: { label: "위에서", at: [0, 11, 2.3], to: [0, 0, 2.4], fov: 50 },
  violin: { label: "바이올린", at: [0.35, 1.5, 3.75], to: [1.1, 1.05, 2.85], fov: 50 },
};

// 개발 중 특정 순간을 고정해서 볼 때 쓴다. 예: ?t=3.2&gauge=10&view=top&violins=8
const query = new URLSearchParams(window.location.search);
const frozenTime = query.has("t") ? Number(query.get("t")) : null;
/** ?curtain=S&ct=1.6 은 커튼콜의 1.6초 순간을 고정해서 본다 */
const INSTRUMENT_OF: Record<string, Instrument> = Object.fromEntries(Object.keys(INSTRUMENTS).map((id) => [id, id as Instrument]));
const queryGrade = query.get("curtain") as Grade | null;
/** ?curtain=S&feat=perfect 는 MAX COMBO(max)·PERFECT PLAY(perfect) 자막까지 본다 */
const queryFeat = query.get("feat") as Feat | null;
const frozenCurtain = query.has("ct") ? Number(query.get("ct")) : null;
const cam = query.get("cam")?.split(",").map(Number);
const initialView = (query.get("view") ?? "seat") as View;

function Clock({ live, synth }: { live: RefObject<Live>; synth: ViolinSynth }) {
  useFrame(({ gl }, delta) => {
    if (query.has("stats")) document.title = `그리기 ${gl.info.render.calls}회 · 삼각형 ${gl.info.render.triangles}`;
    const now = frozenTime ?? synth.heard;
    live.current.clock += delta;
    const call = live.current.curtain;
    if (call && frozenCurtain !== null) call.at = live.current.clock - frozenCurtain;
    live.current.songTime = now === null || now < 0 ? null : now;
  }, -1);
  return null;
}

type Preview = { grade: Grade; feat: Feat | null };

/** 확인용 패널에서 MAX COMBO·PERFECT PLAY를 미리 볼 때의 결과 */
function sampleBoard(feat: Feat, total: number): Board {
  const great = feat === "perfect" ? 0 : Math.round(total * 0.08);
  const score = Math.round((100000 * (total - great * 0.2)) / total);
  return { score, combo: total, maxCombo: total, counts: { PERFECT: total - great, GREAT: great, GOOD: 0, WRONG: 0, MISS: 0 }, judgments: [], extraHits: 0, feat, last: null };
}

/** 커튼콜 동안 내 자리에서 바라보는 곳. 일어선 객석 */
const APPLAUDING = { to: [0, 1.75, 9] as Vec3, fov: 48 };

/** 내 자리에서는 연주가 끝나면 고개를 들어 객석을 보고, 커튼콜이 끝나면 되돌린다. */
function LookUp({ live, active }: { live: RefObject<Live>; active: boolean }) {
  const k = useRef(0);
  useFrame(({ camera, controls }, delta) => {
    const want = live.current.curtain ? 1 : 0;
    if (!active) {
      k.current = 0;
      return;
    }
    if (k.current === 0 && want === 0) return;
    k.current = MathUtils.damp(k.current, want, 2.4, Math.min(delta, 0.05));
    if (want === 0 && k.current < 0.001) k.current = 0;
    const seat = VIEWS.seat;
    const target = (controls as unknown as { target: Vector3; update(): void } | null)?.target;
    if (!target) return;
    target.set(...seat.to).lerp(new Vector3(...APPLAUDING.to), k.current);
    (camera as PerspectiveCamera).fov = MathUtils.lerp(seat.fov, APPLAUDING.fov, k.current);
    (camera as PerspectiveCamera).updateProjectionMatrix();
    (controls as unknown as { update(): void }).update();
  });
  return null;
}

export function Lights() {
  const target = useMemo(() => {
    const o = new Object3D();
    o.position.set(0, 0.6, 3.1);
    return o;
  }, []);
  return (
    <>
      <hemisphereLight args={["#ffe6cc", "#4a241c", 1.15]} />
      <primitive object={target} />
      <spotLight
        position={[-2.5, 7.5, 1]}
        target={target}
        angle={0.78}
        penumbra={0.7}
        intensity={230}
        color="#fff0d8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.015}
      />
      {/* 지휘자와 단원 얼굴 쪽을 채우는 빛 */}
      <spotLight position={[1.5, 6.5, -6]} target={target} angle={0.5} penumbra={1} intensity={165} color="#ffd7a8" />
      {/* 객석에 옅게 번지는 발코니 조명 */}
      <pointLight position={[0, 5, 11]} intensity={70} distance={20} color="#ff9d5c" />
    </>
  );
}

function CameraRig({ view }: { view: View }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as { target: Vector3; update(): void } | null;
  useEffect(() => {
    const { at, to, fov } = cam ? { at: cam.slice(0, 3) as Vec3, to: cam.slice(3, 6) as Vec3, fov: cam[6] } : VIEWS[view];
    camera.position.set(...at);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    controls?.target.set(...to);
    controls?.update();
  }, [view, camera, controls]);
  // 내 자리에서는 악기가 시야에 고정돼야 해서 드래그로 돌리지 않는다
  return <OrbitControls makeDefault enableDamping={false} enabled={view !== "seat"} />;
}

export function ScenePrototype({ account, onMember, practice = false, guest = false, guestNickname = "게스트", volume = 100, backingVolume = 100, onExit }: { account?: Account; onMember?: () => void; practice?: boolean; guest?: boolean; guestNickname?: string; volume?: number; backingVolume?: number; onExit: () => void }) {
  const synth = useMemo(() => new ViolinSynth(), []);
  const [view, setView] = useState<View>(initialView in VIEWS ? initialView : "seat");
  const [gauge, setGauge] = useState(Number(query.get("gauge") ?? 70));
  const [violins, setViolins] = useState(Number(query.get("violins") ?? 6));
  const [open, setOpen] = useState(false);
  const [hints, setHints] = useState(query.get("hints") !== "0");
  /** 자동 연주와 다른 악기 합주의 음량(%). 100이 기본값 */
  const [volumes, setVolumes] = useState({ auto: 100, backing: backingVolume });
  useEffect(() => { synth.setMasterVolume(volume / 100); }, [synth, volume]);
  useEffect(() => { synth.setVolume("backing", backingVolume / 100); }, [synth, backingVolume]);
  /** 게스트에게 랭킹 등록 안내 창을 띄웠는지 */
  const [inviting, setInviting] = useState(false);
  const [pressed, setPressed] = useState<string | null>(null);
  /** 연주 화면. 기본은 떨어지는 노트이고 ?mode=sheet 이면 악보로 연다 */
  const [mode, setMode] = useState<"notes" | "sheet">(query.get("mode") === "sheet" ? "sheet" : "notes");
  /** 내가 연주하는 악기. ?play=flute, ?play=timpani, ?play=percussion 으로 골라 열 수 있다 */
  const [instrument, setInstrument] = useState<Instrument>(INSTRUMENT_OF[query.get("play") ?? ""] ?? "violin");
  const { keys, clef } = INSTRUMENTS[instrument];
  const live = useRef<Live>({ songTime: null, gauge, glanceUntil: -1, clock: 0, manual: null, hits: [], blow: null, curtain: null });
  const seats = useMemo(() => {
    // 내가 팀파니를 치면 팀파니 단원의 자리는 비운다
    const others = instrument === "timpani" ? OTHER_SEATS.filter((seat) => seat.role !== "timpani") : OTHER_SEATS;
    return [...violinSeats(violins), ...others];
  }, [violins, instrument]);
  const mood = moodOf(gauge);
  const game = usePerformance({ instrument, synth, live, setGauge, practice });
  const { status, board, start, stop, pause, resume, press } = game;
  const save = useSaveResult({ status, board, instrument, level: game.level, official: game.official, token: practice || guest ? null : (account?.token ?? null) });
  const busy = status === "playing" || status === "paused";
  const time = useCallback(() => frozenTime ?? synth.heard, [synth]);
  /** 타악기는 가로 레인 하나로만 본다 */
  const across = instrument === "percussion";
  const lanes = across || mode === "notes";
  const struck = useCallback(
    (seconds: number) => [0, 1].map((i) => {
      const hit = live.current.hits[i];
      return hit !== undefined && live.current.clock - hit.at < seconds;
    }),
    [],
  );

  useEffect(() => {
    live.current.gauge = gauge;
  }, [gauge]);

  // 자동 연주를 듣다가 인내심을 0으로 내리면 즉시 멈춘다
  useEffect(() => {
    if (status === "listening" && mood === "over") {
      synth.stop();
      game.stop();
    }
  }, [mood, status, synth, game.stop]);
  useEffect(() => () => synth.stop(), [synth]);

  /** 확인용 패널에서 미리 보는 커튼콜의 등급 */
  const [preview, setPreview] = useState<Preview | null>(
    queryGrade && queryGrade in APPLAUSE ? { grade: queryGrade, feat: queryFeat && queryFeat in FEATS ? queryFeat : null } : null,
  );
  /** 커튼콜 중에 결과 창(레인)이 다시 떴는지 */
  const [revealed, setRevealed] = useState(false);
  // 곡을 끝까지 마치면 커튼콜. 게임 오버는 중간에 끊긴 공연이라 하지 않는다
  const ended: Grade | null = status === "clear" ? gradeOf(board.score) : status === "idle" ? (preview?.grade ?? null) : null;
  /** 곡이 끝나면 레인에 fin.을 먼저 보여 주고 나서 커튼콜을 시작한다 */
  const [finDone, setFinDone] = useState(frozenCurtain !== null);
  const closing = ended !== null && !finDone;
  // 연주할 때는 마지막 음이 끝나기 조금 전부터 띄운다
  const fin = closing || (status === "playing" && game.finale);
  const called = finDone ? ended : null;
  const away = called !== null && !revealed;
  const feat = status === "clear" ? board.feat : status === "idle" ? (preview?.feat ?? null) : null;

  useEffect(() => {
    if (!ended) return;
    const timer = window.setTimeout(() => setFinDone(true), FIN_SECONDS * 1000);
    return () => {
      window.clearTimeout(timer);
      setFinDone(frozenCurtain !== null);
    };
  }, [ended]);

  useEffect(() => {
    if (called && feat) synth.fanfare(feat).catch(console.error);
  }, [called, feat, synth]);

  useEffect(() => {
    if (!called) return;
    live.current.curtain = { at: live.current.clock, grade: called, starers: starersOf(live.current.gauge, seats) };
    synth.applaud(called).catch(console.error);
    const hold = frozenCurtain !== null && frozenCurtain < RESULT_DELAY;
    const timer = hold ? undefined : window.setTimeout(() => setRevealed(true), RESULT_DELAY * 1000);
    return () => {
      window.clearTimeout(timer);
      live.current.curtain = null;
      setRevealed(false);
    };
    // 커튼콜 중에 단원 수를 바꿔도 처음부터 다시 하지 않는다
  }, [called, synth]);

  const endPreview = useCallback(() => {
    setPreview(null);
    synth.stop();
  }, [synth]);

  const mistake = useCallback(() => {
    void synth.squeak();
    live.current.glanceUntil = live.current.clock + 1.6;
    setGauge((g) => Math.max(game.endless ? 1 : 0, g - 8));
  }, [synth, game.endless]);

  useEffect(() => {
    // 로그인 창에 입력하는 글자를 연주 키로 가로채지 않는다
    if (inviting) return;
    // 누른 순간만 쓴다. 떼는 시점은 화면의 키 표시를 끄는 데만 쓰고 소리와 동작에는 영향이 없다
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // fin.과 커튼콜 중에 누른 Space와 ESC는 결과 창을 바로 띄우기만 한다
      if ((closing || away) && (e.code === "Space" || e.code === "Escape")) {
        e.preventDefault();
        if (!e.repeat) {
          setFinDone(true);
          setRevealed(true);
        }
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        if (status === "paused") resume();
        else if (status !== "playing") {
          setPreview(null);
          start();
        }
        return;
      }
      if (e.code === "Escape") {
        if (status === "playing") pause();
        else if (status === "paused") resume();
        else if (status === "listening") stop();
        return;
      }
      const note = keyNoteOf(e.code, keys);
      if (!note) return;
      e.preventDefault();
      if (e.repeat) return;
      setPressed(note.key);
      press(e.code, Math.max(0, performance.now() - e.timeStamp) / 1000);
    };
    const up = (e: KeyboardEvent) => setPressed((now) => (now && e.code === codeOf(now) ? null : now));
    const blur = () => setPressed(null);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [status, closing, away, inviting, keys, start, stop, pause, resume, press]);

  return (
    <main className="proto">
      <Canvas shadows camera={{ fov: VIEWS.seat.fov, near: 0.05, far: 60, position: MY_EYE }} dpr={[1, 2]}>
        <color attach="background" args={["#12070a"]} />
        <fog attach="fog" args={["#1a090b", 9, 34]} />
        <Lights />
        <Clock live={live} synth={synth} />
        <Hall live={live} />
        <Suspense fallback={null}>
          {seats.map((seat) => (
            <Musician key={seat.id} seat={seat} live={live} />
          ))}
          {instrument === "violin" && <Me live={live} firstPerson={view === "seat"} />}
          {instrument === "flute" && <MyFlute live={live} firstPerson={view === "seat"} />}
          {instrument === "timpani" && <MyTimpani live={live} firstPerson={view === "seat"} />}
          {instrument === "percussion" && <MyPercussion live={live} firstPerson={view === "seat"} />}
        </Suspense>
        <CameraRig view={view} />
        <LookUp live={live} active={view === "seat" && !cam} />
      </Canvas>

      <Hud
        score={board.score}
        combo={board.combo}
        gauge={gauge}
        mood={mood}
        progress={game.progress}
        status={status}
        onPause={pause}
        onResume={resume}
      />

      {away && feat && <Surtitle feat={feat} />}

      <section className={`sheet${lanes ? " lanes" : ""}${across && status !== "over" && status !== "clear" && !(preview?.feat && revealed) ? " band" : ""}${away ? " away" : ""}`} inert={away} aria-label={lanes ? "연주 레인" : "악보"}>
        <header>
          {/* 프로그램북처럼 곡 제목 맞은편에 적는다. 악보 화면은 지시어가 악보에 이미 있다 */}
          {instrument === "violin" && mode === "notes" && (busy || status === "listening") && <Directions time={time} />}
          {practice && <em>연습 중 · 틀려도 끝나지 않아요</em>}
          {!practice && guest && <em>{guestNickname} · 게스트 연주 (랭킹 제외)</em>}
          <b>Canon In D</b>
          <span>Johann Pachelbel</span>
        </header>
        {game.failed && <p role="alert">음원을 불러오지 못했어요. 새로고침해 주세요.</p>}
        <div className="stage">
          {across ? (
            <BandNotes keys={keys} chart={game.chart} time={time} markOf={game.markOf} preview={game.from} struck={struck} />
          ) : mode === "notes" ? (
            <FallingNotes keys={keys} chart={game.chart} time={time} markOf={game.markOf} preview={game.from} pressed={pressed} />
          ) : (
            <ScoreSheet clef={clef} chart={game.chart} time={time} markOf={game.markOf} hints={hints} preview={game.from} />
          )}
          {fin && <p className="fin">fin.</p>}
          {status === "paused" && (
            <div className="overlay">
              <h2>일시정지</h2>
              <div className="actions">
                <button className="primary" onClick={resume}>
                  계속하기
                </button>
                <button onClick={stop}>나가기</button>
              </div>
            </div>
          )}
        </div>
        {!busy && status !== "over" && status !== "clear" && (
          <footer>
            <button
              className="primary"
              onClick={(e) => {
                e.currentTarget.blur();
                setPreview(null);
                start();
              }}
            >
              {game.fromBar > 1 ? `${game.fromBar}마디부터 연주` : practice ? "연습 시작" : "연주 시작"} (Space)
            </button>
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                setPreview(null);
                if (status === "listening") stop();
                else game.listen();
              }}
            >
              {status === "listening" ? "듣기 멈추기" : "악보 들어보기"}
            </button>
            <label>
              악기
              <select
                value={instrument}
                onChange={(e) => {
                  setPreview(null);
                  setInstrument(e.target.value as Instrument);
                  e.target.blur();
                }}
              >
                {Object.entries(INSTRUMENTS).map(([id, { label }]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {!across && <label>
              화면
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as "notes" | "sheet");
                  e.target.blur();
                }}
              >
                <option value="notes">떨어지는 노트</option>
                <option value="sheet">악보</option>
              </select>
            </label>}
            <label>
              난이도
              <select
                value={game.level}
                onChange={(e) => {
                  game.setLevel(e.target.value as Difficulty);
                  e.target.blur();
                }}
              >
                {Object.entries(RULES).map(([id, rules]) => (
                  <option key={id} value={id}>
                    {rules.label}
                  </option>
                ))}
              </select>
            </label>
            {!lanes && (
              <label>
                <input
                  type="checkbox"
                  checked={hints}
                  onChange={(e) => {
                    setHints(e.target.checked);
                    e.target.blur();
                  }}
                />
                자판 힌트
              </label>
            )}
            {instrument === "violin" && <label>
              바이올린 소리
              <select
                defaultValue={synth.sound}
                onChange={(e) => {
                  synth.sound = e.target.value as Sound;
                  void synth.tap("A4", 1);
                  e.target.blur();
                }}
              >
                {Object.entries(SOUNDS).map(([id, sound]) => (
                  <option key={id} value={id}>
                    {sound.label}
                  </option>
                ))}
              </select>
            </label>}
            <button onClick={onExit}>처음 화면</button>
          </footer>
        )}
        <Judgment countdown={game.countdown} last={board.last} keys={keys} />
        {(status === "over" || (status === "clear" && revealed)) && (
          <Result board={board} save={save} over={status === "over"} onRetry={start} onClose={stop} onRank={account && guest && !practice && status === "clear" ? () => setInviting(true) : undefined} />
        )}
        {status === "idle" && preview?.feat && revealed && (
          <Result
            board={sampleBoard(preview.feat, game.chart.length)}
            over={false}
            onRetry={() => {
              setPreview(null);
              start();
            }}
            onClose={endPreview}
          />
        )}
      </section>

      <aside className="panel">
        <button
          onClick={(e) => {
            setOpen(!open);
            e.currentTarget.blur();
          }}
          aria-expanded={open}
        >
          {open ? "확인용 패널 접기" : "확인용 패널"}
        </button>
        {open && (
          <>
            <button onClick={mistake} disabled={mood === "over" || busy}>
              틀린 음 내기
            </button>
            <label>
              <span>
                인내심 <b>{Math.round(gauge)}</b> · {MOOD_LABEL[mood]}
              </span>
              <input type="range" min={0} max={100} value={gauge} disabled={busy} onChange={(e) => setGauge(Number(e.target.value))} />
            </label>
            <label>
              <span>
                바이올린 <b>{violins}</b>명 · 전체 단원 <b>{seats.length - 1}</b>명
              </span>
              <input type="range" min={2} max={10} step={2} value={violins} onChange={(e) => setViolins(Number(e.target.value))} />
            </label>
            <label>
              <span>
                시작 마디 <b>{game.fromBar}</b> / {game.barCount}
              </span>
              <input
                type="range"
                min={1}
                max={game.barCount}
                value={game.fromBar}
                disabled={busy || status === "listening"}
                onChange={(e) => game.setFromBar(Number(e.target.value))}
              />
            </label>
            <div className="steps">
              {([-1, 1] as const).map((step) => (
                <button
                  key={step}
                  disabled={busy || status === "listening" || game.fromBar + step < 1 || game.fromBar + step > game.barCount}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    game.setFromBar(game.fromBar + step);
                  }}
                >
                  {step < 0 ? "◀ 이전 마디" : "다음 마디 ▶"}
                </button>
              ))}
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={game.endless}
                onChange={(e) => {
                  game.setEndless(e.target.checked);
                  e.target.blur();
                }}
              />
              인내심 안 바닥나기
            </label>
            {(
              [
                ["auto", "자동 연주 음량"],
                ["backing", "다른 악기 음량"],
              ] as const
            ).map(([part, label]) => (
              <label key={part}>
                <span>
                  {label} <b>{volumes[part]}</b>%
                </span>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={volumes[part]}
                  onChange={(e) => {
                    const percent = Number(e.target.value);
                    setVolumes((now) => ({ ...now, [part]: percent }));
                    synth.setVolume(part, percent / 100);
                  }}
                />
              </label>
            ))}
            <div className="curtain">
              <span>커튼콜 미리 보기 (인내심 값에 따라 돌아보는 단원이 달라져요)</span>
              <div className="steps">
                {(Object.keys(APPLAUSE) as Grade[]).map((g) => (
                  <button
                    key={g}
                    disabled={status !== "idle"}
                    aria-pressed={preview?.grade === g && !preview.feat}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      endPreview();
                      // 같은 등급을 다시 눌러도 처음부터 보여 준다
                      if (preview?.grade !== g || preview.feat) window.setTimeout(() => setPreview({ grade: g, feat: null }));
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <div className="steps">
                {(Object.keys(FEATS) as Feat[]).map((f) => (
                  <button
                    key={f}
                    disabled={status !== "idle"}
                    aria-pressed={preview?.feat === f}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      endPreview();
                      if (preview?.feat !== f) window.setTimeout(() => setPreview({ grade: "S", feat: f }));
                    }}
                  >
                    {FEATS[f].name}
                  </button>
                ))}
              </div>
            </div>
            <div className="views">
              {(Object.keys(VIEWS) as View[]).map((v) => (
                <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
                  {VIEWS[v].label}
                </button>
              ))}
            </div>
          </>
        )}
      </aside>

      {inviting && account && (
        <RankingInvite
          account={account}
          onMember={() => onMember?.()}
          onReplay={() => {
            setInviting(false);
            onMember?.();
            start();
          }}
          onClose={() => setInviting(false)}
        />
      )}

      {/* 노트 화면에는 레인 아래에 키가 적혀 있다 */}
      <ul className="keys" hidden={lanes || away}>
        {keys.map((k, i) => (
          <li key={k.key} className={`${pressed === k.key ? "on" : ""}${i === keys.length / 2 ? " right" : ""}`}>
            <b>{k.key}</b>
            {k.name}
          </li>
        ))}
      </ul>
    </main>
  );
}
