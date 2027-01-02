import { Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { BPM } from "../../score/canonInC";
import { MALLET } from "../props/timpaniModel";
import { loadModel } from "../testModels";
import type { PlayerInput } from "./posture";
import { DRUMS, type DrumHit, TimpaniPlayer } from "./TimpaniPlayer";

const input = (clock: number): PlayerInput => ({
  songTime: null, clock, dt: 1 / 60, gauge: 70, bpm: BPM, watcher: new Vector3(0, 1.86, -0.75), glanceUntil: -1, manual: null,
});
let model: Awaited<ReturnType<typeof loadModel>>;
beforeAll(async () => {
  model = await loadModel("man");
});

/** from초부터 to초까지 60fps로 움직인다 */
function run(player: TimpaniPlayer, from: number, to: number, hits: (DrumHit | undefined)[]) {
  for (let t = from; t <= to + 1e-6; t += 1 / 60) player.update(input(t), hits);
}
const hitOn = (drum: number, at: number, roll = false, duration = 0.5) => {
  const hits: (DrumHit | undefined)[] = [];
  hits[drum] = { drum, at, duration, roll };
  return hits;
};

describe("TimpaniPlayer", () => {
  it("키를 치면 0.05초 안에 채가 그 북의 가죽에 닿았다가 튀어 오른다", () => {
    DRUMS.forEach(({ x, z, r }, drum) => {
      const player = new TimpaniPlayer(model);
      run(player, 0, 1, []);
      const side = drum < 2 ? "L" : "R";
      const top = player.tip(side).y;
      const hits = hitOn(drum, 1);
      let low = Infinity;
      for (let t = 1; t < 1.06; t += 1 / 60) {
        player.update(input(t), hits);
        const tip = player.tip(side);
        if (tip.y < low) {
          low = tip.y;
          expect(Math.hypot(tip.x - x, tip.z - z), `북 ${drum}`).toBeLessThan(low < player.top + 0.05 ? r : Infinity);
        }
      }
      expect(low - MALLET.head - player.top, `북 ${drum}`).toBeLessThan(0.03);
      run(player, 1.07, 1.5, hits);
      expect(player.tip(side).y).toBeGreaterThan(top - 0.03);
    });
  });

  it("네 북 어디를 쳐도 손이 채에서 떨어지지 않는다", () => {
    for (const drum of [0, 1, 2, 3]) {
      const player = new TimpaniPlayer(model);
      run(player, 0, 0.3, hitOn(drum, 0));
      expect(player.reachError[drum < 2 ? "L" : "R"], `북 ${drum}`).toBeLessThan(0.01);
    }
  });

  it("롤을 굴리는 동안에는 채가 계속 북 가까이에서 오르내린다", () => {
    const player = new TimpaniPlayer(model);
    const hits = hitOn(0, 0, true, 1.5);
    run(player, 0, 0.3, hits);
    const heights: number[] = [];
    for (let t = 0.3; t < 1.3; t += 1 / 60) {
      player.update(input(t), hits);
      heights.push(player.tip("L").y);
    }
    const turns = heights.filter((h, i) => i > 0 && i < heights.length - 1 && h < heights[i - 1] && h <= heights[i + 1]).length;
    expect(turns).toBeGreaterThanOrEqual(5);
    expect(Math.max(...heights) - player.top).toBeLessThan(0.15);
  });

  it("양손의 북을 같은 순간에 쳐도 둘 다 움직인다", () => {
    const player = new TimpaniPlayer(model);
    run(player, 0, 1, []);
    const hits = Object.assign(hitOn(0, 1), { 3: { drum: 3, at: 1, duration: 0.5, roll: false } });
    run(player, 1, 1 + 2 / 60, hits);
    for (const side of ["L", "R"] as const) expect(player.tip(side).y - player.top).toBeLessThan(0.08);
  });
});
