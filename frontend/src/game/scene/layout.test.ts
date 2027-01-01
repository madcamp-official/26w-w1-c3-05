import { type Object3D, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { DEMO_BPM, canonDemo } from "../score/canonDemo";
import { MY_EYE, OTHER_SEATS, STAGE, type Seat, violinSeats } from "./layout";
import { StandInPlayer } from "./rig/StandInPlayer";
import { ViolinPlayer } from "./rig/ViolinPlayer";
import { loadModel } from "./testModels";

const EYE = new Vector3(...MY_EYE);
const SEATS = [...violinSeats(6), ...OTHER_SEATS];
const ALL = [...violinSeats(10), ...OTHER_SEATS];
let source: Record<"man" | "woman", Object3D>;

beforeAll(async () => {
  source = { man: await loadModel("man"), woman: await loadModel("woman") };
});

function play(seat: Seat, gauge: number) {
  const player = seat.role === "violin" ? new ViolinPlayer(source[seat.look.body], canonDemo, seat.phase, seat.look) : new StandInPlayer(source[seat.look.body], seat.role, seat.phase, seat.look);
  player.object.position.set(...seat.position);
  player.object.rotation.y = (seat.yaw * Math.PI) / 180;
  const reach = { L: 0, R: 0 };
  for (let t = 0; t < 6; t += 1 / 30) {
    player.update({ songTime: t, clock: t, dt: 1 / 30, gauge, bpm: DEMO_BPM, watcher: EYE, glanceUntil: -1, manual: null });
    reach.L = Math.max(reach.L, player.reachError.L);
    reach.R = Math.max(reach.R, player.reachError.R);
  }
  return { player, reach };
}

describe("편성 배치", () => {
  it("기본 편성은 단원 11명과 지휘자다", () => {
    expect(SEATS.filter((s) => s.role !== "conductor")).toHaveLength(11);
    expect(new Set(SEATS.map((s) => s.id)).size).toBe(SEATS.length);
  });

  it("사람끼리 겹치지 않고 모두 무대 위에 있다", () => {
    for (const [i, a] of ALL.entries()) {
      expect((Math.abs(a.position[0]) / STAGE.x) ** 4 + (a.position[2] / STAGE.z) ** 4).toBeLessThan(1);
      for (const b of ALL.slice(i + 1)) {
        expect(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]), `${a.id} ↔ ${b.id}`).toBeGreaterThan(0.7);
      }
    }
  });

  it.each(SEATS)("$id: 얼굴이 내 화면 안에 있고, 인내심이 바닥나면 나를 쳐다본다", (seat) => {
    const { player, reach } = play(seat, 10);
    const head = player.object.getObjectByName("Head")!;
    const at = head.getWorldPosition(new Vector3());

    const camera = new PerspectiveCamera(52, 16 / 9, 0.05, 60);
    camera.position.copy(EYE);
    camera.lookAt(0, 1.34, 4);
    camera.updateMatrixWorld();
    const screen = at.clone().project(camera);
    expect(Math.abs(screen.x)).toBeLessThan(0.97);
    expect(screen.y).toBeGreaterThan(-0.4); // 아래 30%는 악보 자리
    expect(screen.y).toBeLessThan(0.95);

    const face = new Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new Quaternion()));
    expect((face.angleTo(EYE.clone().sub(at)) * 180) / Math.PI).toBeLessThan(25);
    expect(Math.max(reach.L, reach.R)).toBeLessThan(0.02);
  });

  it("외모가 완전히 같은 단원이 없고 남녀가 섞여 있다", () => {
    expect(new Set(ALL.map((s) => JSON.stringify(s.look))).size).toBe(ALL.length);
    const women = SEATS.filter((s) => s.look.body === "woman").length;
    expect(women).toBeGreaterThanOrEqual(4);
    expect(women).toBeLessThanOrEqual(8);
  });

  it("게임 오버면 지휘자가 지휘봉을 내린다", () => {
    const seat = OTHER_SEATS.find((s) => s.role === "conductor")!;
    const wrist = (gauge: number) => play(seat, gauge).player.object.getObjectByName("WristR")!.getWorldPosition(new Vector3()).y;
    expect(wrist(70) - wrist(0)).toBeGreaterThan(0.3);
  });
});
