import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { INSTRUMENTS, type Instrument } from "../game/instruments";
import { type Difficulty, RULES } from "../game/judgment/rules";
import { BPM, CHART_LENGTH } from "../game/score/canonInC";
import { chartIdOf, saveRecord } from "./records";

afterEach(() => vi.unstubAllGlobals());

const catalog = JSON.parse(readFileSync(new URL("../../../backend/app/data/catalog.json", import.meta.url), "utf8"));
const charts = (Object.keys(INSTRUMENTS) as Instrument[]).flatMap((i) => (Object.keys(RULES) as Difficulty[]).map((d) => [i, d] as const));

// 다르면 서버가 기록을 거절한다. 음표를 바꿨다면 VERSIONS와 catalog.json에 새 버전을 추가한다
it.each(charts)("서버에 등록된 악보와 음표 수가 같다: %s %s", (instrument, difficulty) => {
  expect(catalog.charts.find((c: { id: string }) => c.id === chartIdOf(instrument, difficulty))).toMatchObject({
    song_id: "canon", instrument, difficulty, total_notes: INSTRUMENTS[instrument].chartOf(difficulty).length,
  });
});

it("서버에 등록된 곡의 빠르기와 길이가 같다", () => {
  expect(catalog.songs).toEqual([expect.objectContaining({ id: "canon", bpm: BPM, duration_ms: Math.round(CHART_LENGTH * 1000) })]);
});

it("회원 토큰으로 판정 순서를 보낸다", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  const body = { play_id: "id", mode: "LIVE", instrument: "timpani", difficulty: "easy", chart_id: chartIdOf("timpani", "easy"), judgments: ["PERFECT", "EXTRA", "MISS"] } as const;
  await saveRecord("token", body);
  const [path, options] = fetchMock.mock.calls[0];
  expect([path, options.method, options.headers.Authorization]).toEqual(["/api/records", "POST", "Bearer token"]);
  expect(JSON.parse(options.body)).toEqual(body);
});
