/** 판정 범위, 인내심 증감, 점수와 등급. 수치는 docs/planning/기능명세서.md의 세부 정책 2·3번을 따른다. */
export type Judgment = "PERFECT" | "GREAT" | "GOOD" | "WRONG" | "MISS";
export type Difficulty = "easy" | "normal" | "hard";

export type Rules = {
  label: string;
  /** 판정 범위(초) */
  window: { PERFECT: number; GREAT: number; GOOD: number };
  gauge: Record<Judgment, number>;
  /** 판정 구간 밖에서 키를 눌렀을 때 */
  extra: number;
};

const LOOSE = { PERFECT: 0.06, GREAT: 0.12, GOOD: 0.2 };

export const RULES: Record<Difficulty, Rules> = {
  easy: { label: "쉬움", window: LOOSE, gauge: { PERFECT: 2, GREAT: 1, GOOD: 0, WRONG: -8, MISS: -10 }, extra: -2 },
  normal: { label: "보통", window: LOOSE, gauge: { PERFECT: 1, GREAT: 0.5, GOOD: 0, WRONG: -5, MISS: -6 }, extra: -1.5 },
  hard: {
    label: "어려움",
    window: { PERFECT: 0.03, GREAT: 0.06, GOOD: 0.1 },
    gauge: { PERFECT: 0.5, GREAT: 0.25, GOOD: 0, WRONG: -3, MISS: -4 },
    extra: -1,
  },
};

/** 완주한 판에만 붙는 기록. max는 MAX COMBO, perfect는 PERFECT PLAY */
export type Feat = "max" | "perfect";
export const FEATS: Record<Feat, { name: string; line: string }> = {
  max: { name: "MAX COMBO", line: "모든 음을 끊김 없이 이었습니다" },
  perfect: { name: "PERFECT PLAY", line: "모든 음이 정확했습니다" },
};

export const START_GAUGE = 70;
export const WEIGHT: Record<Judgment, number> = { PERFECT: 1, GREAT: 0.8, GOOD: 0.5, WRONG: 0, MISS: 0 };

export const gradeOf = (score: number) => (score >= 97000 ? "S" : score >= 95000 ? "A" : score >= 90000 ? "B" : score >= 80000 ? "C" : "D");
