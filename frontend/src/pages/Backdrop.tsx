import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useRef } from "react";
import { type Live, Musician } from "../game/scene/Ensemble";
import { MY_EYE, OTHER_SEATS, violinSeats } from "../game/scene/layout";
import { Hall } from "../game/scene/props/Hall";
import { Lights } from "./ScenePrototype";

const SEATS = [...violinSeats(6), ...OTHER_SEATS];
/** 단원들이 평소처럼 앉아 있다가 돌아보기까지의 시간(초) */
const TURN_AFTER = 1.4;

function Aim() {
  const camera = useThree((s) => s.camera);
  useEffect(() => camera.lookAt(0, 1.5, 4), [camera]);
  return null;
}

/** 시작 화면과 랭킹 뒤에 깔리는 공연장. staring이면 잠시 뒤 단원 전원이 나를 쳐다본다. */
export function Backdrop({ staring }: { staring: boolean }) {
  const live = useRef<Live>({ songTime: null, gauge: 90, glanceUntil: -1, clock: 0, manual: null, hits: [], blow: null, curtain: null });
  return (
    <div className="backdrop" aria-hidden="true">
      <Canvas shadows camera={{ fov: 52, near: 0.05, far: 60, position: MY_EYE }} dpr={[1, 2]}>
        <color attach="background" args={["#12070a"]} />
        <fog attach="fog" args={["#1a090b", 9, 34]} />
        <Aim />
        <Lights />
        <Hall />
        <Suspense fallback={null}>
          <Tick live={live} staring={staring} />
          {SEATS.map((seat) => (
            <Musician key={seat.id} seat={seat} live={live} />
          ))}
        </Suspense>
      </Canvas>
    </div>
  );
}

function Tick({ live, staring }: { live: React.RefObject<Live>; staring: boolean }) {
  const since = useRef(0);
  useEffect(() => {
    since.current = 0;
  }, [staring]);
  useFrame((_, delta) => {
    // 모델을 불러오느라 길어진 첫 프레임은 세지 않는다
    const dt = Math.min(delta, 0.05);
    live.current.clock += dt;
    since.current += dt;
    live.current.gauge = staring && since.current > TURN_AFTER ? 0 : 90;
  }, -1);
  return null;
}
