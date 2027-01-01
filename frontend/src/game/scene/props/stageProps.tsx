import { useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";

export const SEAT_HEIGHT = 0.47;

export function Chair() {
  return (
    <group position={[0, 0, -0.06]}>
      <mesh position={[0, SEAT_HEIGHT - 0.03, 0.03]} castShadow receiveShadow>
        <boxGeometry args={[0.44, 0.05, 0.42]} />
        <meshStandardMaterial color="#4a1518" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.78, -0.2]} rotation-x={-0.1} castShadow>
        <boxGeometry args={[0.4, 0.3, 0.035]} />
        <meshStandardMaterial color="#4a1518" roughness={0.85} />
      </mesh>
      {[-0.19, 0.19].flatMap((x) =>
        [-0.17, 0.21].map((z) => (
          <mesh key={`${x}${z}`} position={[x, z < 0 ? 0.4 : 0.22, z]} castShadow>
            <cylinderGeometry args={[0.012, 0.012, z < 0 ? 0.8 : 0.44, 8]} />
            <meshStandardMaterial color="#171313" roughness={0.5} />
          </mesh>
        )),
      )}
    </group>
  );
}

/** 오선과 음표를 대충 그린 악보 텍스처. 읽히는 악보는 화면 아래 UI가 맡는다. */
function useSheetTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 360;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f3ead6";
    g.fillRect(0, 0, 512, 360);
    g.fillStyle = "#cbbd9f";
    g.fillRect(254, 0, 4, 360);
    g.strokeStyle = "#3b332b";
    g.fillStyle = "#2a241f";
    for (const px of [24, 276]) {
      for (let row = 0; row < 6; row++) {
        const y = 36 + row * 54;
        g.lineWidth = 1;
        for (let l = 0; l < 5; l++) {
          g.beginPath();
          g.moveTo(px, y + l * 6);
          g.lineTo(px + 212, y + l * 6);
          g.stroke();
        }
        for (let n = 0; n < 11; n++) {
          const nx = px + 26 + n * 17;
          const ny = y + 24 - ((n * 7 + row * 5) % 9) * 3;
          g.beginPath();
          g.ellipse(nx, ny, 4.4, 3.2, -0.35, 0, Math.PI * 2);
          g.fill();
          g.fillRect(nx + 3.4, ny - 18, 1.3, 18);
        }
      }
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
}

/** 보면대. 원점은 바닥, 악보 면은 -Z(연주자 쪽)를 본다. */
export function MusicStand(props: { position: [number, number, number]; rotation?: [number, number, number]; height?: number }) {
  const sheet = useSheetTexture();
  const h = props.height ?? 1.0;
  return (
    <group position={props.position} rotation={props.rotation}>
      <mesh position={[0, h / 2, 0]} castShadow>
        <cylinderGeometry args={[0.011, 0.014, h, 10]} />
        <meshStandardMaterial color="#141215" roughness={0.45} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <group key={i} rotation-y={(i * Math.PI * 2) / 3}>
          <mesh position={[0, 0.09, 0.13]} rotation-x={1.05} castShadow>
            <cylinderGeometry args={[0.008, 0.008, 0.31, 8]} />
            <meshStandardMaterial color="#141215" roughness={0.45} />
          </mesh>
        </group>
      ))}
      <group position={[0, h, 0]} rotation-x={0.42}>
        <mesh position={[0, 0.13, 0]} castShadow>
          <boxGeometry args={[0.48, 0.32, 0.012]} />
          <meshStandardMaterial color="#1b181c" roughness={0.5} />
        </mesh>
        <mesh position={[0, -0.025, -0.03]} castShadow>
          <boxGeometry args={[0.48, 0.012, 0.06]} />
          <meshStandardMaterial color="#1b181c" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.13, -0.0085]} rotation-y={Math.PI} receiveShadow>
          <planeGeometry args={[0.43, 0.29]} />
          <meshStandardMaterial map={sheet} roughness={0.95} />
        </mesh>
      </group>
    </group>
  );
}
