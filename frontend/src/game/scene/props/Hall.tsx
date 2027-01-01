import { useLayoutEffect, useMemo, useRef } from "react";
import { BackSide, CanvasTexture, CapsuleGeometry, Color, DoubleSide, type InstancedMesh, Object3D, RepeatWrapping, Shape, SRGBColorSpace, Vector2 } from "three";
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

function Instances({ spots, place, color, children }: {
  spots: Spot[];
  place: (o: Object3D, s: Spot, i: number) => void;
  color?: (i: number) => string;
  children: React.ReactNode;
}) {
  const ref = useRef<InstancedMesh>(null);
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

const SUITS = ["#231d22", "#1a1a20", "#2f2320", "#33211f", "#20262b"];
const SKINS = ["#a87a5b", "#8f6346", "#b98c6d", "#6c4731", "#9c7153"];

function Audience() {
  const { spots, jitter } = useMemo(() => {
    const all = audienceSpots();
    const rand = seeded(20270101);
    return { spots: all, jitter: all.map(() => [rand(), rand(), rand()] as const) };
  }, []);
  const people = useMemo(() => {
    const keep = spots.map((s, i) => ({ s, j: jitter[i] })).filter(({ j }) => j[2] > 0.07); // 빈자리도 조금 남긴다
    return { spots: keep.map((k) => k.s), jitter: keep.map((k) => k.j) };
  }, [spots, jitter]);
  const body = useMemo(() => new CapsuleGeometry(0.19, 0.34, 3, 8), []);
  const place = useMemo(
    () => ({
      seat: (o: Object3D) => void o.translateZ(-0.24).translateY(0.52),
      body: (o: Object3D, _s: Spot, i: number) => {
        o.translateX((people.jitter[i][0] - 0.5) * 0.08).translateY(0.62);
        o.scale.set(1, 0.95 + people.jitter[i][1] * 0.15, 0.72);
      },
      head: (o: Object3D, _s: Spot, i: number) => {
        o.translateX((people.jitter[i][0] - 0.5) * 0.08).translateY(1.1 + people.jitter[i][1] * 0.09);
        o.scale.set(0.9, 1.12, 1);
      },
      hair: (o: Object3D, _s: Spot, i: number) => {
        o.translateX((people.jitter[i][0] - 0.5) * 0.08).translateY(1.135 + people.jitter[i][1] * 0.09).translateZ(-0.022);
        o.scale.set(0.98, 1.05, 1);
      },
    }),
    [people],
  );
  const colors = useMemo(
    () => ({
      body: (i: number) => SUITS[Math.floor(people.jitter[i][0] * SUITS.length)],
      head: (i: number) => SKINS[Math.floor(people.jitter[i][1] * SKINS.length)],
      hair: (i: number) => (people.jitter[i][2] > 0.86 ? "#6d675f" : people.jitter[i][0] > 0.6 ? "#2b1a12" : "#14100f"),
    }),
    [people],
  );
  return (
    <group>
      <Instances spots={spots} place={place.seat}>
        <boxGeometry args={[0.52, 0.82, 0.08]} />
        <meshStandardMaterial color="#54131a" roughness={0.9} />
      </Instances>
      <Instances spots={people.spots} place={place.body} color={colors.body}>
        <primitive object={body} attach="geometry" />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
      <Instances spots={people.spots} place={place.head} color={colors.head}>
        <icosahedronGeometry args={[0.108, 2]} />
        <meshStandardMaterial roughness={0.8} />
      </Instances>
      <Instances spots={people.spots} place={place.hair} color={colors.hair}>
        <icosahedronGeometry args={[0.112, 2]} />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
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
export function Hall() {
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
      <Audience />
    </group>
  );
}
