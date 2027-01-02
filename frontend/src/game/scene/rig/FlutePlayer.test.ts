import { Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { BPM } from "../../score/canonInC";
import { FLUTE_KEYS } from "../../score/canonFlute";
import { loadModel } from "../testModels";
import { type Breath, FlutePlayer } from "./FlutePlayer";
import { fluteFingering } from "./fluteFingering";
import type { PlayerInput } from "./posture";

const input = (clock: number, more: Partial<PlayerInput> = {}): PlayerInput => ({
  songTime: null, clock, dt: 1 / 60, gauge: 70, bpm: BPM, watcher: new Vector3(0, 1.86, -0.75), glanceUntil: -1, manual: null, ...more,
});
let model: Awaited<ReturnType<typeof loadModel>>;
beforeAll(async () => {
  model = await loadModel("man");
});

/** from초부터 to초까지 60fps로 움직인다 */
function run(player: FlutePlayer, from: number, to: number, blow: Breath | null, more: Partial<PlayerInput> = {}) {
  for (let t = from; t <= to + 1e-6; t += 1 / 60) player.update(input(t, more), blow);
}
const breath = (pitch: string, at: number): Breath => ({ pitch, at, duration: 0.5 });

describe("FlutePlayer", () => {
  it("키 여섯 개의 음은 운지가 모두 다르다", () => {
    const shapes = FLUTE_KEYS.map(({ pitch }) => fluteFingering(pitch).join(""));
    expect(new Set(shapes).size).toBe(FLUTE_KEYS.length);
  });

  it("키를 치면 0.1초 안에 그 음의 운지가 된다", () => {
    const player = new FlutePlayer(model);
    run(player, 0, 1, breath("C5", 0));
    FLUTE_KEYS.forEach(({ pitch }, i) => {
      run(player, 1 + i, 1.1 + i, breath(pitch, 1 + i));
      fluteFingering(pitch).forEach((want, key) => expect(Math.abs(player.press[key] - want), `${pitch} 키 ${key}`).toBeLessThan(0.05));
    });
  });

  it("어느 음을 불어도 두 손과 손가락 끝이 플루트에서 떨어지지 않는다", () => {
    const player = new FlutePlayer(model);
    FLUTE_KEYS.forEach(({ pitch }, i) => {
      run(player, i, i + 0.9, breath(pitch, i));
      expect(player.reachError.L, pitch).toBeLessThan(0.005);
      expect(player.reachError.R, pitch).toBeLessThan(0.005);
      player.fingerError.forEach((error, finger) => expect(error, `${pitch} 손가락 ${finger}`).toBeLessThan(0.006));
    });
  });

  it("공연이 끝나면 플루트를 내린다", () => {
    const player = new FlutePlayer(model);
    run(player, 0, 2, null);
    const held = player.fluteHeight;
    run(player, 2, 5, null, { gauge: 0 });
    expect(held - player.fluteHeight).toBeGreaterThan(0.15);
  });
});
