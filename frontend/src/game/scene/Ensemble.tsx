import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { type RefObject, useMemo } from "react";
import { Vector3 } from "three";
import { DEMO_BPM, canonDemo } from "../score/canonDemo";
import { MY_EYE, type Seat } from "./layout";
import { createMarimba, createPiano, createTimpani } from "./props/instrumentBlockout";
import { Chair, MusicStand } from "./props/stageProps";
import type { PlayerInput } from "./rig/posture";
import { StandInPlayer } from "./rig/StandInPlayer";
import { ViolinPlayer } from "./rig/ViolinPlayer";

export const MODEL = { man: "/models/musician-man.glb", woman: "/models/musician-woman.glb" } as const;

/** useFrame에서 매 프레임 읽는 값. React 상태로 두면 프레임마다 다시 렌더링된다. */
export type Live = Pick<PlayerInput, "songTime" | "clock" | "gauge" | "glanceUntil" | "manual">;

const INSTRUMENT = { piano: createPiano, marimba: createMarimba, timpani: createTimpani } as const;

export function Musician({ seat, live, solo }: { seat: Seat; live: RefObject<Live>; solo?: boolean }) {
  const { scene } = useGLTF(MODEL[seat.look.body]);
  const player = useMemo(
    () => (seat.role === "violin" ? new ViolinPlayer(scene, canonDemo, seat.phase, seat.look) : new StandInPlayer(scene, seat.role, seat.phase, seat.look)),
    [scene, seat],
  );
  const instrument = useMemo(() => (seat.role in INSTRUMENT ? INSTRUMENT[seat.role as keyof typeof INSTRUMENT]() : null), [seat.role]);
  const watcher = useMemo(() => new Vector3(...MY_EYE), []);
  useFrame((_, delta) => {
    const s = live.current;
    player.update({ ...s, manual: solo ? s.manual : null, dt: Math.min(delta, 0.05), bpm: DEMO_BPM, watcher });
  });
  const seated = seat.role === "violin" || seat.role === "flute";
  return (
    <group position={seat.position} rotation-y={(seat.yaw * Math.PI) / 180}>
      <primitive object={player.object} />
      {instrument && <primitive object={instrument} />}
      {seated && <Chair />}
      {seated && <MusicStand position={[0.1, 0, 0.92]} rotation={[0, 0.1, 0]} height={0.78} />}
      {seat.role === "conductor" && <MusicStand position={[0, -seat.position[1], 0.72]} height={0.95} />}
    </group>
  );
}

useGLTF.preload(MODEL.man);
useGLTF.preload(MODEL.woman);
