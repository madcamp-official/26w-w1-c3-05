import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { type RefObject, useEffect, useMemo } from "react";
import { Vector3 } from "three";
import { BPM, type ChartNote } from "../score/canonInC";
import { MY_EYE, MY_HOLD, MY_LOOK, MY_BODY, type Seat } from "./layout";
import { createMarimba, createPiano, createTimpani } from "./props/instrumentBlockout";
import { Chair, MusicStand } from "./props/stageProps";
import type { PlayerInput } from "./rig/posture";
import { StandInPlayer } from "./rig/StandInPlayer";
import { ViolinPlayer } from "./rig/ViolinPlayer";

export const MODEL = { man: "/models/musician-man.glb", woman: "/models/musician-woman.glb" } as const;

/** useFrame에서 매 프레임 읽는 값. React 상태로 두면 프레임마다 다시 렌더링된다. */
export type Live = Pick<PlayerInput, "songTime" | "clock" | "gauge" | "glanceUntil" | "manual">;

const INSTRUMENT = { piano: createPiano, marimba: createMarimba, timpani: createTimpani } as const;

export function Musician({ seat, live, chart }: { seat: Seat; live: RefObject<Live>; chart: ChartNote[] }) {
  const { scene } = useGLTF(MODEL[seat.look.body]);
  const player = useMemo(
    () => (seat.role === "violin" ? new ViolinPlayer(scene, chart, seat.phase, seat.look) : new StandInPlayer(scene, seat.role, seat.phase, seat.look)),
    [scene, seat, chart],
  );
  const instrument = useMemo(() => (seat.role in INSTRUMENT ? INSTRUMENT[seat.role as keyof typeof INSTRUMENT]() : null), [seat.role]);
  const watcher = useMemo(() => new Vector3(...MY_EYE), []);
  useFrame((_, delta) => {
    const s = live.current;
    player.update({ ...s, dt: Math.min(delta, 0.05), bpm: BPM, watcher });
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

/** 내 몸. 내 자리 시점에서는 팔과 악기만, 다른 시점에서는 온몸이 보인다. */
export function Me({ live, firstPerson }: { live: RefObject<Live>; firstPerson: boolean }) {
  const { scene } = useGLTF(MODEL[MY_LOOK.body]);
  const player = useMemo(() => new ViolinPlayer(scene, [], 0.5, MY_LOOK, { self: true, hold: MY_HOLD }), [scene]);
  const watcher = useMemo(() => new Vector3(...MY_EYE), []);
  useEffect(() => player.setFirstPerson(firstPerson), [player, firstPerson]);
  // 카메라 움직임보다 먼저 갱신해야 한 프레임 밀리지 않는다
  useFrame((_, delta) => player.update({ ...live.current, dt: Math.min(delta, 0.05), bpm: BPM, watcher }));
  return (
    <group position={MY_BODY}>
      <primitive object={player.object} />
    </group>
  );
}

useGLTF.preload(MODEL.man);
useGLTF.preload(MODEL.woman);
