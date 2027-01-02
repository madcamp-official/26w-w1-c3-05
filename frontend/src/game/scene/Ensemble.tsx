import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { type Group, MathUtils, Vector3 } from "three";
import { type Grade, bowTiming } from "../curtain";
import { BPM, originalChart } from "../score/canonInC";
import { MY_BODY, MY_EYE, MY_FLUTE_BODY, MY_HOLD, MY_LOOK, MY_TIMPANI_BODY, type Seat } from "./layout";
import { createMarimba, createPiano, createTimpani } from "./props/instrumentBlockout";
import { Chair, MusicStand } from "./props/stageProps";
import type { PlayerInput } from "./rig/posture";
import { type Breath, FlutePlayer } from "./rig/FlutePlayer";
import { StandInPlayer } from "./rig/StandInPlayer";
import { type DrumHit, TimpaniPlayer } from "./rig/TimpaniPlayer";
import { ViolinPlayer } from "./rig/ViolinPlayer";
import { PercussionPlayer } from "./rig/PercussionPlayer";

export const MODEL = { man: "/models/musician-man.glb", woman: "/models/musician-woman.glb" } as const;

/** useFrame에서 매 프레임 읽는 값. React 상태로 두면 프레임마다 다시 렌더링된다. */
export type Live = Pick<PlayerInput, "songTime" | "clock" | "gauge" | "glanceUntil" | "manual"> & {
  /** 내가 팀파니를 칠 때, 북마다 마지막으로 친 것 */
  hits: (DrumHit | undefined)[];
  /** 내가 플루트를 불 때, 마지막으로 분 음. at은 clock 기준 */
  blow: Breath | null;
  /** 커튼콜 중이면 시작 시각(clock 기준), 객석 반응의 등급, 나를 돌아볼 단원 */
  curtain: { at: number; grade: Grade; starers: Set<string> } | null;
};

/** 돌아보는 단원은 객석 쪽에서 내 쪽으로 이만큼(도) 몸을 덜 돌린다. 나머지는 목으로 돌린다 */
const STARE_TURN = 55;
/** 의자에서 일어설 때 앞으로 나오는 거리(m). 의자에 다리가 박히지 않게 한다 */
const STEP_OUT = 0.3;

const INSTRUMENT = { piano: createPiano, marimba: createMarimba, timpani: createTimpani } as const;

export function Musician({ seat, live }: { seat: Seat; live: RefObject<Live> }) {
  const { scene } = useGLTF(MODEL[seat.look.body]);
  const player = useMemo(
    () => (seat.role === "violin" ? new ViolinPlayer(scene, originalChart, seat.phase, seat.look) : new StandInPlayer(scene, seat.role, seat.phase, seat.look)),
    [scene, seat],
  );
  const instrument = useMemo(() => (seat.role in INSTRUMENT ? INSTRUMENT[seat.role as keyof typeof INSTRUMENT]() : null), [seat.role]);
  const watcher = useMemo(() => new Vector3(...MY_EYE), []);
  const body = useRef<Group>(null);
  useFrame((_, delta) => {
    const s = live.current;
    const call = s.curtain;
    player.update({ ...s, songTime: call ? null : s.songTime, dt: Math.min(delta, 0.05), bpm: BPM, watcher });
    const group = body.current!;
    if (!call) {
      group.rotation.y = 0;
      group.position.set(0, 0, 0);
      return;
    }
    const { rise, lean } = bowTiming(s.clock - call.at);
    const stare = call.starers.has(seat.id);
    // 객석(+Z)을 향해 돌아선다. 나는 객석 반대편이라, 돌아보는 단원은 내 쪽 어깨를 열어 둔다
    const side = seat.position[0] >= MY_EYE[0] ? -1 : 1;
    const facing = stare ? side * -STARE_TURN : 0;
    const turn = MathUtils.euclideanModulo(facing - seat.yaw + 180, 360) - 180;
    group.rotation.y = MathUtils.degToRad(turn) * rise;
    const step = seated ? STEP_OUT * rise : 0;
    group.position.set(0, 0, step);
    group.updateWorldMatrix(true, true);
    player.takeBow({ rise, lean, stare }, watcher);
  });
  const seated = seat.role === "violin" || seat.role === "flute";
  return (
    <group position={seat.position} rotation-y={(seat.yaw * Math.PI) / 180}>
      <group ref={body}>
        <primitive object={player.object} />
      </group>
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
  const body = useRef<Group>(null);
  useFrame((_, delta) => {
    const call = live.current.curtain;
    player.update({ ...live.current, rest: call !== null, dt: Math.min(delta, 0.05), bpm: BPM, watcher });
    // 내 자리 시점에서는 커튼콜 때 악기를 화면 아래로 내려서 객석이 보이게 한다
    const down = call && firstPerson ? bowTiming(live.current.clock - call.at).rise : 0;
    body.current!.position.y = MY_BODY[1] - 0.9 * down;
  });
  return (
    <group ref={body} position={MY_BODY}>
      <primitive object={player.object} />
    </group>
  );
}

/**
 * 플루트를 부는 나. 내 자리 시점에서는 악기를 앞으로 내밀어 두 손이 보이게 하고,
 * 다른 시점에서는 그 자세가 어색해서 플루트 단원과 같은 연주자를 대신 앉혀 둔다.
 */
export function MyFlute({ live, firstPerson }: { live: RefObject<Live>; firstPerson: boolean }) {
  const { scene } = useGLTF(MODEL[MY_LOOK.body]);
  const player = useMemo(() => {
    const me = new FlutePlayer(scene, MY_LOOK);
    me.setFirstPerson(true);
    return me;
  }, [scene]);
  const seated = useMemo(() => new StandInPlayer(scene, "flute", 0.5, MY_LOOK), [scene]);
  const watcher = useMemo(() => new Vector3(...MY_EYE), []);
  const body = useRef<Group>(null);
  useFrame((_, delta) => {
    const s = live.current;
    const input = { ...s, dt: Math.min(delta, 0.05), bpm: BPM, watcher };
    if (!firstPerson) return seated.update({ ...input, songTime: s.curtain ? null : s.songTime });
    player.update({ ...input, rest: s.curtain !== null }, s.blow);
    const down = s.curtain ? bowTiming(s.clock - s.curtain.at).rise : 0;
    body.current!.position.y = MY_FLUTE_BODY[1] - 0.9 * down;
  });
  return (
    <>
      <group ref={body} position={MY_FLUTE_BODY} visible={firstPerson}>
        <primitive object={player.object} />
      </group>
      <group position={[MY_BODY[0], 0, MY_BODY[2]]} visible={!firstPerson}>
        <primitive object={seated.object} />
        <Chair />
      </group>
    </>
  );
}

/** 왼손에 큰북, 오른손에 세워 둔 심벌. 친 것은 live.hits[0](큰북, F)과 live.hits[1](심벌, J)로 읽는다 */
export function MyPercussion({ live, firstPerson }: { live: RefObject<Live>; firstPerson: boolean }) {
  const { scene } = useGLTF(MODEL[MY_LOOK.body]);
  const player = useMemo(() => new PercussionPlayer(scene, MY_LOOK), [scene]);
  const watcher = useMemo(() => new Vector3(...MY_EYE), []);
  useEffect(() => player.setFirstPerson(firstPerson), [player, firstPerson]);
  const body = useRef<Group>(null);
  useFrame((_, delta) => {
    const s = live.current;
    player.update({ ...s, rest: s.curtain !== null, dt: Math.min(delta, 0.05), bpm: BPM, watcher }, s.hits);
    const down = s.curtain && firstPerson ? bowTiming(s.clock - s.curtain.at).rise : 0;
    body.current!.position.y = MY_TIMPANI_BODY[1] - 0.9 * down;
  });
  return (
    <group ref={body} position={MY_TIMPANI_BODY}>
      <primitive object={player.object} />
    </group>
  );
}

/** 팀파니를 치는 내 팔과 북 네 개 */
export function MyTimpani({ live, firstPerson }: { live: RefObject<Live>; firstPerson: boolean }) {
  const { scene } = useGLTF(MODEL[MY_LOOK.body]);
  const player = useMemo(() => new TimpaniPlayer(scene, MY_LOOK), [scene]);
  const watcher = useMemo(() => new Vector3(...MY_EYE), []);
  useEffect(() => player.setFirstPerson(firstPerson), [player, firstPerson]);
  const body = useRef<Group>(null);
  useFrame((_, delta) => {
    const s = live.current;
    player.update({ ...s, rest: s.curtain !== null, dt: Math.min(delta, 0.05), bpm: BPM, watcher }, s.hits);
    const down = s.curtain && firstPerson ? bowTiming(s.clock - s.curtain.at).rise : 0;
    body.current!.position.y = MY_TIMPANI_BODY[1] - 0.9 * down;
  });
  return (
    <group ref={body} position={MY_TIMPANI_BODY}>
      <primitive object={player.object} />
    </group>
  );
}

useGLTF.preload(MODEL.man);
useGLTF.preload(MODEL.woman);
