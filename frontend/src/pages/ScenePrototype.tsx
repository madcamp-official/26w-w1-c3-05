import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { type RefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Object3D, type PerspectiveCamera, Vector3 } from "three";
import { ViolinSynth } from "../game/audio/violinSynth";
import { type Live, Me, Musician } from "../game/scene/Ensemble";
import { CONDUCTOR, MY_EYE, OTHER_SEATS, violinSeats } from "../game/scene/layout";
import { Hall } from "../game/scene/props/Hall";
import { MOOD_LABEL, moodOf } from "../game/scene/rig/gaze";
import { DEMO_LENGTH, canonDemo } from "../game/score/canonDemo";
import { KEY_NOTES, keyNoteOf } from "../game/score/keys";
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
const initialView = (query.get("view") ?? "seat") as View;

function Clock({ live, synth }: { live: RefObject<Live>; synth: ViolinSynth }) {
  useFrame(({ gl }, delta) => {
    if (query.has("stats")) document.title = `그리기 ${gl.info.render.calls}회 · 삼각형 ${gl.info.render.triangles}`;
    const now = frozenTime ?? synth.now;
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
    const { at, to, fov } = VIEWS[view];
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
  const [guide, setGuide] = useState(query.get("guide") === "1");
  const [open, setOpen] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [pressed, setPressed] = useState<string | null>(null);
  const live = useRef<Live>({ songTime: null, gauge, glanceUntil: -1, clock: 0, manual: null });
  const seats = useMemo(() => [...violinSeats(violins), ...OTHER_SEATS], [violins]);
  const mood = moodOf(gauge);

  useEffect(() => {
    live.current.gauge = gauge;
  }, [gauge]);

  const play = useCallback(() => {
    setPlaying(true);
    void synth.start(canonDemo, DEMO_LENGTH, play);
  }, [synth]);
  const stop = useCallback(() => {
    synth.stop();
    setPlaying(false);
  }, [synth]);

  // 인내심이 바닥나면 연주를 즉시 멈춘다
  useEffect(() => {
    if (mood === "over") stop();
  }, [mood, stop]);
  useEffect(() => () => synth.stop(), [synth]);

  const mistake = useCallback(() => {
    void synth.squeak();
    live.current.glanceUntil = live.current.clock + 1.6;
    setGauge((g) => Math.max(0, g - 8));
  }, [synth]);

  useEffect(() => {
    const held: string[] = [];
    const sound = () => {
      const note = keyNoteOf(held[held.length - 1] ?? "");
      setPressed(note?.key ?? null);
      if (note) {
        live.current.manual = { fingering: note.fingering, at: live.current.clock, releasedAt: null };
        void synth.hold(note.pitch);
      } else {
        if (live.current.manual) live.current.manual.releasedAt ??= live.current.clock;
        synth.release();
      }
    };
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || live.current.gauge <= 0) return;
      const note = keyNoteOf(e.key);
      if (!note || held.includes(note.key)) return;
      held.push(note.key);
      sound();
    };
    // 여러 키를 겹쳐 누르면 마지막 키를 연주하고, 떼면 아직 누르고 있는 키로 돌아간다
    const up = (e: KeyboardEvent) => {
      const i = held.indexOf(e.key.toUpperCase());
      if (i < 0) return;
      const wasLast = i === held.length - 1;
      held.splice(i, 1);
      if (wasLast) sound();
    };
    const blur = () => {
      held.length = 0;
      sound();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [synth]);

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

      {guide && <div className="guide">악보가 놓일 자리 (아래 30%)</div>}

      <aside className="panel">
        <button onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "패널 접기" : "패널 펼치기"}
        </button>
        {open && (
          <>
            <button className="primary" onClick={playing ? stop : play} disabled={mood === "over"}>
              {playing ? "연주 멈추기" : "연주 시작"}
            </button>
            <button onClick={mistake} disabled={mood === "over"}>
              틀린 음 내기
            </button>
            <label>
              <span>
                인내심 <b>{gauge}</b> · {MOOD_LABEL[mood]}
              </span>
              <input type="range" min={0} max={100} value={gauge} onChange={(e) => setGauge(Number(e.target.value))} />
            </label>
            <label>
              <span>
                바이올린 <b>{violins}</b>명 · 전체 단원 <b>{violins + OTHER_SEATS.length - 1}</b>명
              </span>
              <input type="range" min={2} max={10} step={2} value={violins} onChange={(e) => setViolins(Number(e.target.value))} />
            </label>
            <label className="check">
              <input type="checkbox" checked={guide} onChange={(e) => setGuide(e.target.checked)} />
              악보 자리 표시
            </label>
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

      <ul className="keys">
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
