import { useFrame } from "@react-three/fiber";
import { type RefObject, useLayoutEffect, useMemo, useRef } from "react";
import { BackSide, CanvasTexture, CapsuleGeometry, Color, DoubleSide, type InstancedMesh, MathUtils, Object3D, Quaternion, RepeatWrapping, Shape, SRGBColorSpace, Vector2, Vector3 } from "three";
import { APPLAUSE, CLAP_TIMES } from "../../curtain";
import type { Live } from "../Ensemble";
import { CONDUCTOR, RISER, STAGE } from "../layout";

const CENTER_Z = 1;
const WALL = 17;
const ARC = 3.3;

/** 늘 같은 배치가 나오도록 고정된 난수를 쓴다. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

type Spot = { x: number; y: number; z: number; yaw: number };

/** 지휘자 뒤로 부채꼴로 펼쳐진 객석 좌표. 가운데 통로 두 줄을 비운다. */
function audienceSpots(): Spot[] {
  const spots: Spot[] = [];
  const row = (radius: number, y: number, half: number, aisles: boolean) => {
    const step = 0.62 / radius;
    for (let a = -half; a <= half; a += step) {
      if (aisles && Math.abs(Math.abs(a) - 0.3) < 0.55 / radius) continue;
      spots.push({ x: Math.sin(a) * radius, y, z: CENTER_Z + Math.cos(a) * radius, yaw: a + Math.PI });
    }
  };
  for (let r = 0; r < 9; r++) row(7.9 + r * 0.88, -0.95 + r * 0.17, 0.66 + r * 0.045, true);
  for (let r = 0; r < 2; r++) row(15.7 + r * 0.75, 3.15 + r * 0.35, 1.05, false);
  return spots;
}

function Instances({ spots, place, color, children, ref: outer }: {
  ref?: RefObject<InstancedMesh | null>;
  spots: Spot[];
  place: (o: Object3D, s: Spot, i: number) => void;
  color?: (i: number) => string;
  children: React.ReactNode;
}) {
  const own = useRef<InstancedMesh>(null);
  const ref = outer ?? own;
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const o = new Object3D();
    const c = new Color();
    spots.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.set(0, s.yaw, 0);
      o.scale.setScalar(1);
      place(o, s, i);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (color) mesh.setColorAt(i, c.set(color(i)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [spots, place, color]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, spots.length]}>
      {children}
    </instancedMesh>
  );
}

const UP = new Vector3(0, 1, 0);
const SUITS = ["#231d22", "#1a1a20", "#2f2320", "#33211f", "#20262b"];
const SKINS = ["#a87a5b", "#8f6346", "#b98c6d", "#6c4731", "#9c7153"];

/** 일어선 관객의 몸이 올라가는 높이(m) */
const STAND_UP = 0.36;

function Audience({ live }: { live?: RefObject<Live> }) {
  const { spots, jitter } = useMemo(() => {
    const all = audienceSpots();
    const rand = seeded(20270101);
    return { spots: all, jitter: all.map(() => [rand(), rand(), rand()] as const) };
  }, []);
  const people = useMemo(() => {
    const keep = spots.map((s, i) => ({ s, j: jitter[i] })).filter(({ j }) => j[2] > 0.07); // 빈자리도 조금 남긴다
    const rand = seeded(1224);
    // wish는 작을수록 먼저 일어서고 박수를 치는 사람
    return { spots: keep.map((k) => k.s), jitter: keep.map((k) => k.j), wish: keep.map(() => rand()), late: keep.map(() => rand()) };
  }, [spots, jitter]);
  const body = useMemo(() => new CapsuleGeometry(0.19, 0.34, 3, 8), []);
  const colors = useMemo(
    () => ({
      body: (i: number) => SUITS[Math.floor(people.jitter[i][0] * SUITS.length)],
      head: (i: number) => SKINS[Math.floor(people.jitter[i][1] * SKINS.length)],
      hair: (i: number) => (people.jitter[i][2] > 0.86 ? "#6d675f" : people.jitter[i][0] > 0.6 ? "#2b1a12" : "#14100f"),
      // 손 인스턴스는 한 사람에 둘씩이다
      hand: (i: number) => SKINS[Math.floor(people.jitter[i >> 1][1] * SKINS.length)],
      arm: (i: number) => SUITS[Math.floor(people.jitter[i >> 1][0] * SUITS.length)],
    }),
    [people],
  );
  /** 사람마다 일어선 정도와 손 모양에 맞춰 몸을 놓는다. 손은 박수를 칠 때만 보인다 */
  const pose = useMemo(() => {
    const shift = (i: number) => (people.jitter[i][0] - 0.5) * 0.08;
    const head = (o: Object3D, i: number, up: number, y: number) => o.translateX(shift(i)).translateY(y + people.jitter[i][1] * 0.09 + up);
    return {
      body: (o: Object3D, i: number, up: number) => {
        o.translateX(shift(i)).translateY(0.62 + up);
        o.scale.set(1, 0.95 + people.jitter[i][1] * 0.15 + up * 0.35, 0.72);
      },
      head: (o: Object3D, i: number, up: number) => {
        head(o, i, up, 1.1);
        o.scale.set(0.9, 1.12, 1);
      },
      hair: (o: Object3D, i: number, up: number) => {
        head(o, i, up, 1.135).translateZ(-0.022);
        o.scale.set(0.98, 1.05, 1);
      },
    };
  }, [people]);
  const still = useMemo(
    () => ({
      seat: (o: Object3D) => void o.translateZ(-0.24).translateY(0.52),
      body: (o: Object3D, _s: Spot, i: number) => pose.body(o, i, 0),
      head: (o: Object3D, _s: Spot, i: number) => pose.head(o, i, 0),
      hair: (o: Object3D, _s: Spot, i: number) => pose.hair(o, i, 0),
    }),
    [pose],
  );

  const parts = { body: useRef<InstancedMesh>(null), head: useRef<InstancedMesh>(null), hair: useRef<InstancedMesh>(null) };
  const hands = useRef<InstancedMesh>(null);
  const arms = useRef<InstancedMesh>(null);
  const moved = useRef(false);
  useLayoutEffect(() => {
    const c = new Color();
    for (const [ref, color] of [[hands, colors.hand], [arms, colors.arm]] as const) {
      const mesh = ref.current!;
      for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, c.set(color(i)));
      mesh.visible = false;
    }
  }, [colors]);

  useFrame(() => {
    const call = live?.current.curtain;
    if (!call && !moved.current) return;
    const t = call ? live!.current.clock - call.at : 0;
    const how = call ? APPLAUSE[call.grade] : null;
    const o = new Object3D();
    const dir = new Vector3();
    const put = (mesh: InstancedMesh, i: number) => {
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    };
    const at = (s: Spot) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.set(0, s.yaw, 0);
      o.scale.setScalar(1);
    };
    people.spots.forEach((s, i) => {
      const wish = people.wish[i];
      const late = people.late[i];
      const stands = how !== null && wish < how.stand;
      const up = stands ? STAND_UP * MathUtils.smoothstep(t, 0.1 + late * 0.7, 0.8 + late * 0.7) : 0;
      for (const name of ["body", "head", "hair"] as const) {
        at(s);
        pose[name](o, i, up);
        put(parts[name].current!, i);
      }
      const claps = how !== null && wish < how.clap && t > 0.25 + late * 0.5;
      const cheers = claps && how.cheer > 0 && late < how.cheer;
      // 0이면 두 손이 맞닿고 1이면 가장 벌어진다
      let open = 1;
      if (claps) {
        if (how.rate > 0) open = Math.abs(Math.sin((t * how.rate * (0.85 + people.jitter[i][1] * 0.3) + late) * Math.PI));
        else open = Math.min(1, ...CLAP_TIMES.map((c) => Math.abs(t - c - 0.02) / 0.45));
      }
      for (const [k, x] of [1, -1].entries()) {
        const hx = cheers ? x * 0.3 : x * (0.035 + open * 0.13);
        const hy = (cheers ? 1.5 + Math.abs(Math.sin(t * 5 + late * 9)) * 0.1 : 1.0) + up;
        const hz = cheers ? 0.05 : 0.27;
        at(s);
        o.translateX(shift(i) + hx).translateY(hy).translateZ(hz);
        o.scale.setScalar(claps ? 1 : 0);
        put(hands.current!, i * 2 + k);
        // 어깨에서 손까지 잇는 팔
        at(s);
        o.translateX(shift(i) + (x * 0.2 + hx) / 2).translateY((0.88 + up + hy) / 2).translateZ(hz / 2);
        dir.set(hx - x * 0.2, hy - 0.88 - up, hz);
        const length = dir.length();
        o.quaternion.multiply(new Quaternion().setFromUnitVectors(UP, dir.normalize()));
        o.scale.set(claps ? 0.85 : 0, claps ? length : 0, claps ? 0.85 : 0);
        put(arms.current!, i * 2 + k);
      }
    });
    function shift(i: number) {
      return (people.jitter[i][0] - 0.5) * 0.08;
    }
    for (const ref of [parts.body, parts.head, parts.hair, hands, arms]) ref.current!.instanceMatrix.needsUpdate = true;
    hands.current!.visible = arms.current!.visible = call !== null;
    moved.current = call !== null;
  });

  return (
    <group>
      <Instances spots={spots} place={still.seat}>
        <boxGeometry args={[0.52, 0.82, 0.08]} />
        <meshStandardMaterial color="#54131a" roughness={0.9} />
      </Instances>
      <Instances ref={parts.body} spots={people.spots} place={still.body} color={colors.body}>
        <primitive object={body} attach="geometry" />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
      <Instances ref={parts.head} spots={people.spots} place={still.head} color={colors.head}>
        <icosahedronGeometry args={[0.108, 2]} />
        <meshStandardMaterial roughness={0.8} />
      </Instances>
      <Instances ref={parts.hair} spots={people.spots} place={still.hair} color={colors.hair}>
        <icosahedronGeometry args={[0.112, 2]} />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
      <instancedMesh ref={hands} args={[undefined, undefined, people.spots.length * 2]} frustumCulled={false}>
        <icosahedronGeometry args={[0.052, 1]} />
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={arms} args={[undefined, undefined, people.spots.length * 2]} frustumCulled={false}>
        <cylinderGeometry args={[0.035, 0.05, 1, 6]} />
        <meshStandardMaterial roughness={0.9} />
      </instancedMesh>
    </group>
  );
}

function useCurtain() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 8;
    const g = c.getContext("2d")!;
    for (let x = 0; x < 128; x++) {
      const fold = 0.5 + 0.5 * Math.sin((x / 128) * Math.PI * 4) * 0.8 + 0.1 * Math.sin((x / 128) * Math.PI * 14);
      g.fillStyle = `rgb(${Math.round(34 + fold * 92)}, ${Math.round(6 + fold * 14)}, ${Math.round(10 + fold * 18)})`;
      g.fillRect(x, 0, 1, 8);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = RepeatWrapping;
    t.repeat.set(46, 1);
    return t;
  }, []);
}

const arcSpots = (radius: number, y: number, count: number, half = ARC / 2): Spot[] =>
  Array.from({ length: count }, (_, i) => {
    const a = -half + (i / (count - 1)) * half * 2;
    return { x: Math.sin(a) * radius, y, z: CENTER_Z + Math.cos(a) * radius, yaw: a };
  });

const keep = () => {};

function Balcony({ y }: { y: number }) {
  const front = 15;
  const bulbs = useMemo(() => arcSpots(front - 0.06, y - 0.06, 150), [y]);
  const panels = useMemo(() => arcSpots(front - 0.03, y + 0.42, 30), [y]);
  const args = (r: number, h: number): [number, number, number, number, number, boolean, number, number] => [r, r, h, 72, 1, true, -ARC / 2, ARC];
  return (
    <group>
      <mesh position={[0, y + 0.42, CENTER_Z]}>
        <cylinderGeometry args={args(front, 0.9)} />
        <meshStandardMaterial color="#5b1c1c" roughness={0.7} side={BackSide} />
      </mesh>
      {[y - 0.02, y + 0.88].map((h) => (
        <mesh key={h} position={[0, h, CENTER_Z]}>
          <cylinderGeometry args={args(front - 0.05, 0.09)} />
          <meshStandardMaterial color="#b88a45" roughness={0.45} metalness={0.3} side={BackSide} />
        </mesh>
      ))}
      <mesh position={[0, y - 0.07, CENTER_Z]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[front, WALL, 72, 1, Math.PI * 1.5 - ARC / 2, ARC]} />
        <meshStandardMaterial color="#2a0f10" roughness={1} side={DoubleSide} />
      </mesh>
      <Instances spots={panels} place={keep}>
        <boxGeometry args={[0.95, 0.46, 0.03]} />
        <meshStandardMaterial color="#8a5a32" roughness={0.6} metalness={0.2} />
      </Instances>
      <Instances spots={bulbs} place={keep}>
        <sphereGeometry args={[0.035, 8, 6]} />
        <meshBasicMaterial color="#ffd48a" toneMapped={false} />
      </Instances>
    </group>
  );
}

function Lamps() {
  const spots = useMemo(() => arcSpots(WALL - 0.7, 0, 13, 1.25), []);
  const column = useMemo(() => (o: Object3D) => void o.translateY(1.35), []);
  const globe = useMemo(() => (o: Object3D) => void o.translateY(2.0).translateZ(-0.34), []);
  return (
    <group>
      <Instances spots={spots} place={column}>
        <cylinderGeometry args={[0.14, 0.17, 3.6, 14]} />
        <meshStandardMaterial color="#9c6a38" roughness={0.55} />
      </Instances>
      <Instances spots={spots} place={globe}>
        <sphereGeometry args={[0.13, 14, 10]} />
        <meshBasicMaterial color="#ffe2ad" toneMapped={false} />
      </Instances>
    </group>
  );
}

/** 공연장 임시 세트. 무대, 객석, 커튼 벽, 발코니 두 층. */
export function Hall({ live }: { live?: RefObject<Live> }) {
  const curtain = useCurtain();
  const floor = useMemo(() => {
    const n = 96;
    const round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.45;
    return new Shape(
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return new Vector2(round(Math.cos(a)) * STAGE.x, round(Math.sin(a)) * STAGE.z);
      }),
    );
  }, []);
  return (
    <group>
      <mesh rotation-x={Math.PI / 2} receiveShadow>
        <extrudeGeometry args={[floor, { depth: 1, bevelEnabled: false }]} />
        <meshStandardMaterial color="#5f4733" roughness={0.6} />
      </mesh>
      {/* 내 자리 단 */}
      <mesh position={[0, RISER / 2, -0.9]} receiveShadow castShadow>
        <boxGeometry args={[2.6, RISER, 2.2]} />
        <meshStandardMaterial color="#573520" roughness={0.6} />
      </mesh>
      {/* 지휘대 */}
      <mesh position={[0, CONDUCTOR[1] / 2, CONDUCTOR[2]]} receiveShadow castShadow>
        <boxGeometry args={[1.15, CONDUCTOR[1], 0.95]} />
        <meshStandardMaterial color="#4c1518" roughness={0.7} />
      </mesh>
      <mesh position={[0, -1, CENTER_Z]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[WALL, 64]} />
        <meshStandardMaterial color="#2b0d10" roughness={1} />
      </mesh>
      <mesh position={[0, 4.2, CENTER_Z]}>
        <cylinderGeometry args={[WALL, WALL, 11, 96, 1, true, -ARC / 2, ARC]} />
        <meshStandardMaterial map={curtain} roughness={0.95} side={BackSide} />
      </mesh>
      <Balcony y={2.9} />
      <Balcony y={6.2} />
      <Lamps />
      <Audience live={live} />
    </group>
  );
}
