import { describe, expect, it } from "vitest";
import { BAR_COUNT, BEAT, LINES, autoNotes, autoNotesOf, chart, chartOf, easyAutoNotes, easyChart, originalChart } from "../score/canonInC";
import { keyNoteOf, keyOfPitch } from "../score/keys";
import { Judge } from "./judge";
import { RULES, gradeOf } from "./rules";

const judge = (level: keyof typeof RULES = "normal") => new Judge(chart, RULES[level]);

describe("캐논 악보", () => {
  it("33마디가 모두 4박이고 줄 나눔이 빠짐없이 이어진다", () => {
    expect(BAR_COUNT).toBe(33);
    for (let bar = 1; bar <= BAR_COUNT; bar++) {
      const notes = chart.filter((n) => n.measure === bar);
      expect(notes.reduce((s, n) => s + n.duration, 0)).toBeCloseTo(4 * BEAT);
    }
    expect(LINES.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i))).toEqual(
      Array.from({ length: BAR_COUNT }, (_, i) => i + 1),
    );
    expect(originalChart).toHaveLength(209);
  });

  // 치는 음과 대신 내는 음을 합친 가락
  const heard = (played: typeof chart, auto: typeof chart) =>
    [...played, ...auto].sort((a, b) => a.startTime - b.startTime).map((n) => [n.pitch, n.startTime, n.sounds[0].duration]);
  const original = originalChart.map((n) => [n.pitch, n.startTime, n.duration]);

  it("어려움은 원본을 치고, 보통은 8분음표 자리만 치며 나머지 16분음표는 대신 연주한다", () => {
    expect(chartOf("hard")).toBe(originalChart);
    expect(autoNotesOf("hard")).toEqual([]);
    expect(chartOf("normal")).toBe(chart);
    expect(autoNotesOf("normal")).toBe(autoNotes);
    expect(chart).toHaveLength(161);
    expect(Math.min(...chart.map((n) => n.duration))).toBeCloseTo(BEAT / 2);
    // 치는 음과 대신 내는 음을 합치면 원본 가락이 빈틈없이 난다
    expect(heard(chart, autoNotes)).toEqual(original);
    expect(autoNotes.every((n) => n.value === "16")).toBe(true);
  });

  it("쉬움은 첫째·셋째 박을 8분음표 둘, 둘째·넷째 박을 4분음표로 치고 나머지는 대신 연주한다", () => {
    expect(chartOf("easy")).toBe(easyChart);
    expect(autoNotesOf("easy")).toBe(easyAutoNotes);
    expect(new Set(easyChart.map((n) => n.value))).toEqual(new Set(["8", "4", "h", "w"]));
    // 8분음표 마디는 박마다 2·1·2·1개, 모두 6개다
    expect(easyChart.filter((n) => n.measure === 9).map((n) => n.value)).toEqual(["8", "8", "4", "8", "8", "4"]);
    expect(easyChart.length).toBeLessThan(chart.length);
    for (let bar = 1; bar <= BAR_COUNT; bar++) {
      const notes = easyChart.filter((n) => n.measure === bar);
      expect(notes.reduce((s, n) => s + n.duration, 0)).toBeCloseTo(4 * BEAT);
    }
    expect(heard(easyChart, easyAutoNotes)).toEqual(original);
  });

  it("높은 미와 낮은 미는 같은 D 키로 치고, 소리는 악보의 옥타브를 따른다", () => {
    expect(keyOfPitch("E4")).toBe("D");
    expect(keyOfPitch("E5")).toBe("D");
    expect(keyOfPitch("C4")).toBe("A");
    expect(keyOfPitch("C5")).toBe(";");
    expect(keyNoteOf("Semicolon")?.pitch).toBe("C5");
    const both = chart.filter((n) => n.key === "D").map((n) => n.pitch);
    expect(new Set(both)).toEqual(new Set(["E4", "E5"]));
    expect(chart.every((n) => n.key && n.sounds[0].pitch === n.pitch)).toBe(true);
  });

  it("한글 입력 상태와 상관없이 자판 위치로 키를 읽는다", () => {
    expect(keyNoteOf("KeyD")?.name).toBe("미");
    expect(keyNoteOf("KeyG")).toBeNull();
  });
});

describe("판정", () => {
  it("시간 오차에 따라 PERFECT, GREAT, GOOD을 준다", () => {
    const j = judge();
    const at = (i: number, offset: number) => j.press(chart[i].key!, chart[i].startTime + offset)?.judgment;
    expect(at(0, 0.05)).toBe("PERFECT");
    expect(at(1, -0.1)).toBe("GREAT");
    expect(at(2, 0.19)).toBe("GOOD");
    expect(j.combo).toBe(3);
  });

  it("어려움은 판정 범위가 절반이다", () => {
    expect(judge("hard").press(chart[0].key!, 0.05)?.judgment).toBe("GREAT");
  });

  it("다른 키는 WRONG이고, 그 음표에 MISS를 더하지 않는다", () => {
    const j = judge();
    expect(j.press("S", 0)?.judgment).toBe("WRONG");
    expect(j.advance(0.5)).toBe(0);
    expect(j.judgments).toEqual(["WRONG"]);
    expect(j.gauge).toBe(65);
  });

  it("치지 않고 지나가면 MISS다", () => {
    const j = judge();
    expect(j.advance(chart[0].startTime + 0.19)).toBe(0);
    expect(j.advance(chart[0].startTime + 0.21)).toBe(1);
    expect(j.results[0]).toBe("MISS");
  });

  it("한 음표는 한 번만 판정하고, 구간 밖 입력은 인내심만 줄이며 콤보는 유지한다", () => {
    const j = judge();
    j.press(chart[0].key!, 0);
    expect(j.press(chart[0].key!, 0.05)?.judgment).toBe("EXTRA");
    expect(j.judgments).toHaveLength(1);
    expect(j.combo).toBe(1);
    expect(j.gauge).toBe(71 - 1.5);
  });

  it("곡 시작 전의 손풀기는 감점하지 않는다", () => {
    const j = judge();
    expect(j.press("A", -1)).toBeNull();
    expect(j.gauge).toBe(70);
  });

  it("구간이 겹치면 가장 가까운 음표를 고른다", () => {
    const close = chart.slice(0, 2).map((n, i) => ({ ...n, startTime: i * 0.15 }));
    const j = new Judge(close, RULES.normal);
    expect(j.press(close[1].key!, 0.13)).toMatchObject({ judgment: "PERFECT", index: 1 });
  });

  it("모두 PERFECT면 100,000점 S등급이다", () => {
    const j = judge();
    for (const n of chart) j.press(n.key!, n.startTime);
    expect(j.done).toBe(true);
    expect(j.score).toBe(100000);
    expect(gradeOf(j.score)).toBe("S");
    expect(j.gauge).toBe(100);
    expect(j.maxCombo).toBe(chart.length);
  });

  it("인내심이 0이 되면 그 뒤는 판정하지 않는다", () => {
    const j = judge();
    j.advance(1000);
    expect(j.over).toBe(true);
    expect(j.counts.MISS).toBe(12); // 70 ÷ 6
    expect(j.press("A", 1000)).toBeNull();
  });
});

describe("MAX COMBO와 PERFECT PLAY", () => {
  /** 모든 음표를 맞게 치되, offsets에 적은 음표만 그만큼 어긋나게 친다 */
  const play = (offsets: Record<number, number> = {}) => {
    const j = judge();
    chart.forEach((n, i) => j.press(n.key!, n.startTime + (offsets[i] ?? 0)));
    return j;
  };

  it("모두 PERFECT면 둘 다 된다", () => {
    const j = play();
    expect([j.isMaxCombo, j.isPerfectPlay, j.feat]).toEqual([true, true, "perfect"]);
  });

  it("GREAT나 GOOD이 섞이면 MAX COMBO만 된다", () => {
    const j = play({ 3: 0.1 });
    expect([j.isMaxCombo, j.isPerfectPlay, j.feat]).toEqual([true, false, "max"]);
  });

  it("WRONG이나 MISS가 하나라도 있으면 둘 다 안 된다", () => {
    const wrong = judge();
    chart.forEach((n, i) => wrong.press(i === 0 ? "S" : n.key!, n.startTime));
    expect(wrong.isMaxCombo).toBe(false);
    const missed = judge();
    chart.slice(1).forEach((n) => missed.press(n.key!, n.startTime));
    expect(missed.isMaxCombo).toBe(false);
  });

  it("박자 밖 입력이 있으면 콤보가 끊기지 않아도 인정하지 않는다", () => {
    const j = judge();
    j.press(chart[0].key!, 0);
    j.press(chart[0].key!, 0.05);
    chart.slice(1).forEach((n) => j.press(n.key!, n.startTime));
    expect(j.maxCombo).toBe(chart.length);
    expect(j.isMaxCombo).toBe(false);
  });

  it("곡이 끝나기 전에는 안 된다", () => {
    const j = judge();
    j.press(chart[0].key!, 0);
    expect(j.isMaxCombo).toBe(false);
  });
});

describe("테스트용 인내심 바닥", () => {
  it("floor를 두면 모두 놓쳐도 게임 오버 없이 끝까지 판정한다", () => {
    const j = judge();
    j.floor = 1;
    j.advance(Number.MAX_SAFE_INTEGER);
    expect(j.over).toBe(false);
    expect(j.gauge).toBe(1);
    expect(j.done).toBe(true);
  });
});
