import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import { Suspense, useMemo } from "react";
import { Object3D, Vector3 } from "three";
import { MODEL } from "../game/scene/Ensemble";
import { OTHER_SEATS, type Seat, violinSeats } from "../game/scene/layout";
import { solveTwoBone } from "../game/scene/rig/boneMath";
import { MusicianRig } from "../game/scene/rig/MusicianRig";

const ROLE = { violin: "바이올린", flute: "플루트", piano: "피아노", marimba: "마림바", timpani: "팀파니", conductor: "지휘자" } as const;
const CAST = [...violinSeats(10), ...OTHER_SEATS];
const PER_ROW = 8;

/** 팔을 내리고 서 있는 모습. 외모만 비교할 때 쓴다. */
function Figure({ seat, x, z, y }: { seat: Seat; x: number; y: number; z: number }) {
  const { scene } = useGLTF(MODEL[seat.look.body]);
  const body = useMemo(() => {
    const o = new Object3D();
    const rig = new MusicianRig(scene, seat.look);
    o.add(rig.root);
    return { o, rig };
  }, [scene, seat]);
  useFrame(() => {
    const { o, rig } = body;
    o.updateWorldMatrix(true, false);
    rig.reset();
    rig.stand();
    rig.root.updateWorldMatrix(true, true);
    for (const s of ["L", "R"] as const) {
      const k = s === "L" ? 1 : -1;
      solveTwoBone(rig.arms[s], o.localToWorld(new Vector3(0.27 * k, 1.02, 0.06)), new Vector3(0.4 * k, 0, -1));
    }
  });
  return <primitive object={body.o} position={[x, y, z]} rotation-y={back ? Math.PI : 0} />;
}

const back = new URLSearchParams(window.location.search).has("back");

/** 단원 외모를 한눈에 비교하는 화면. 주소 뒤에 ?cast=1을 붙이면 열리고, &back=1이면 뒷모습을 본다. */
export function CastSheet() {
  return (
    <main className="proto">
      <Canvas camera={{ fov: 15, position: [0, 1.72, 11.5] }} dpr={[1, 2]}>
        <color attach="background" args={["#3a2422"]} />
        <hemisphereLight args={["#fff0e0", "#6a4a40", 1.7]} />
        <directionalLight position={[2, 4, 6]} intensity={2} color="#fff1dc" />
        <Suspense fallback={null}>
          {CAST.map((seat, i) => (
            <Figure key={seat.id} seat={seat} x={((i % PER_ROW) - (PER_ROW - 1) / 2) * 0.66} y={i < PER_ROW ? 0.98 : -0.46} z={i < PER_ROW ? -0.6 : 0} />
          ))}
        </Suspense>
        <OrbitControls target={[0, 1.72, 0]} />
      </Canvas>
      <ol className="cast">
        {CAST.map((s) => (
          <li key={s.id}>{ROLE[s.role]}</li>
        ))}
      </ol>
    </main>
  );
}
