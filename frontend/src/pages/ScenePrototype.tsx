import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { type RefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Object3D, type PerspectiveCamera, Vector3 } from "three";
import { FallingNotes } from "../components/FallingNotes";
import { Hud } from "../components/Hud";
import { Judgment } from "../components/Judgment";
import { ScoreSheet } from "../components/ScoreSheet";
import { SOUNDS, type Sound } from "../game/audio/violinSamples";
import { ViolinSynth } from "../game/audio/violinSynth";
import { type Difficulty, RULES, gradeOf } from "../game/judgment/rules";
import { type Live, Me, Musician } from "../game/scene/Ensemble";
import { CONDUCTOR, MY_EYE, OTHER_SEATS, violinSeats } from "../game/scene/layout";
import { Hall } from "../game/scene/props/Hall";
import { MOOD_LABEL, moodOf } from "../game/scene/rig/gaze";
import { KEY_NOTES, codeOf, keyNoteOf } from "../game/score/keys";
import { usePerformance } from "../game/usePerformance";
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
const cam = query.get("cam")?.split(",").map(Number);
const initialView = (query.get("view") ?? "seat") as View;

function Clock({ live, synth }: { live: RefObject<Live>; synth: ViolinSynth }) {
  useFrame(({ gl }, delta) => {
    if (query.has("stats")) document.title = `그리기 ${gl.info.render.calls}회 · 삼각형 ${gl.info.render.triangles}`;
    const now = frozenTime ?? synth.heard;
    live.current.clock += delta;
    live.current.songTime = now === null || now < 0 ? null : now;
  }, -1);
  return null;
}

function Lights() {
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

export function ScenePrototype() {
  const synth = useMemo(() => new ViolinSynth(), []);
  const [view, setView] = useState<View>(initialView in VIEWS ? initialView : "seat");
  const [gauge, setGauge] = useState(Number(query.get("gauge") ?? 70));
  const [violins, setViolins] = useState(Number(query.get("violins") ?? 6));
  const [open, setOpen] = useState(false);
  const [hints, setHints] = useState(query.get("hints") !== "0");
  /** 자동 연주와 다른 악기 합주의 음량(%). 100이 기본값 */
  const [volumes, setVolumes] = useState({ auto: 100, backing: 100 });
  const [pressed, setPressed] = useState<string | null>(null);
  /** 연주 화면. 기본은 떨어지는 노트이고 ?mode=sheet 이면 악보로 연다 */
  const [mode, setMode] = useState<"notes" | "sheet">(query.get("mode") === "sheet" ? "sheet" : "notes");
  const live = useRef<Live>({ songTime: null, gauge, glanceUntil: -1, clock: 0, manual: null });
  const seats = useMemo(() => [...violinSeats(violins), ...OTHER_SEATS], [violins]);
  const mood = moodOf(gauge);
  const game = usePerformance({ synth, live, setGauge });
  const { status, board, start, stop, pause, resume, press } = game;
  const busy = status === "playing" || status === "paused";
  const time = useCallback(() => frozenTime ?? synth.heard, [synth]);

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

  const mistake = useCallback(() => {
    void synth.squeak();
    live.current.glanceUntil = live.current.clock + 1.6;
    setGauge((g) => Math.max(game.endless ? 1 : 0, g - 8));
  }, [synth, game.endless]);

  useEffect(() => {
    // 누른 순간만 쓴다. 떼는 시점은 화면의 키 표시를 끄는 데만 쓰고 소리와 동작에는 영향이 없다
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        if (status === "paused") resume();
        else if (status !== "playing") start();
        return;
      }
      if (e.code === "Escape") {
        if (status === "playing") pause();
        else if (status === "paused") resume();
        else if (status === "listening") stop();
        return;
      }
      const note = keyNoteOf(e.code);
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
  }, [status, start, stop, pause, resume, press]);

  return (
    <main className="proto">
      <Canvas shadows camera={{ fov: VIEWS.seat.fov, near: 0.05, far: 60, position: MY_EYE }} dpr={[1, 2]}>
        <color attach="background" args={["#12070a"]} />
        <fog attach="fog" args={["#1a090b", 9, 34]} />
        <Lights />
        <Clock live={live} synth={synth} />
        <Hall />
        <Suspense fallback={null}>
          {seats.map((seat) => (
            <Musician key={seat.id} seat={seat} live={live} />
          ))}
          <Me live={live} firstPerson={view === "seat"} />
        </Suspense>
        <CameraRig view={view} />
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

      <section className={mode === "notes" ? "sheet lanes" : "sheet"} aria-label={mode === "notes" ? "연주 레인" : "악보"}>
        <header>
          <b>Canon In D</b>
          <span>Johann Pachelbel</span>
        </header>
        {game.failed && <p role="alert">음원을 불러오지 못했어요. 새로고침해 주세요.</p>}
        <div className="stage">
          {mode === "notes" ? (
            <FallingNotes chart={game.chart} time={time} markOf={game.markOf} preview={game.from} pressed={pressed} />
          ) : (
            <ScoreSheet chart={game.chart} time={time} markOf={game.markOf} hints={hints} preview={game.from} />
          )}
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
          {(status === "over" || status === "clear") && (
            <div className="overlay">
              <h2>{status === "clear" ? "연주를 마쳤어요" : "게임 오버"}</h2>
              <p className="result">
                <b>{board.score.toLocaleString()}</b>점 · 정확도 {(board.score / 1000).toFixed(1)}% · {gradeOf(board.score)}등급 · 최대 콤보{" "}
                {board.maxCombo}
              </p>
              <p>
                {Object.entries(board.counts)
                  .map(([name, count]) => `${name} ${count}`)
                  .join("  ")}
              </p>
              <div className="actions">
                <button className="primary" onClick={start}>
                  다시 연주 (Space)
                </button>
                <button onClick={stop}>닫기</button>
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
                start();
              }}
            >
              {game.fromBar > 1 ? `${game.fromBar}마디부터 연주` : "연주 시작"} (Space)
            </button>
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                if (status === "listening") stop();
                else game.listen();
              }}
            >
              {status === "listening" ? "듣기 멈추기" : "악보 들어보기"}
            </button>
            <label>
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
            </label>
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
            {mode === "sheet" && (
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
            <label>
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
            </label>
          </footer>
        )}
        <Judgment countdown={game.countdown} last={board.last} />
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
                바이올린 <b>{violins}</b>명 · 전체 단원 <b>{violins + OTHER_SEATS.length - 1}</b>명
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

      {/* 노트 화면에는 레인 아래에 키가 적혀 있다 */}
      <ul className="keys" hidden={mode === "notes"}>
        {KEY_NOTES.map((k) => (
          <li key={k.key} className={pressed === k.key ? "on" : ""}>
            <b>{k.key}</b>
            {k.name}
          </li>
        ))}
      </ul>
    </main>
  );
}
