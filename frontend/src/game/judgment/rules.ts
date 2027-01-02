/** 판정 범위, 인내심 증감, 점수와 등급. 수치는 docs/planning/기능명세서.md의 세부 정책 2·3번을 따른다. */
export type Judgment = "PERFECT" | "GREAT" | "GOOD" | "WRONG" | "MISS";
/** 서버 기록에 보내는 발생 순서의 이벤트. EXTRA는 실제 음표 판정이 아니다. */
export type JudgmentEvent = Judgment | "EXTRA";
export type Difficulty = "easy" | "normal" | "hard";
export type Grade = "S" | "A" | "B" | "C" | "D" | "F";

export type Rules = {
  label: string;
  /** 판정 범위(초) */
  window: { PERFECT: number; GREAT: number; GOOD: number };
};

const LOOSE = { PERFECT: 0.06, GREAT: 0.12, GOOD: 0.2 };

export const RULES: Record<Difficulty, Rules> = {
  easy: { label: "쉬움", window: LOOSE },
  normal: { label: "보통", window: LOOSE },
  hard: {
    label: "어려움",
    window: { PERFECT: 0.03, GREAT: 0.06, GOOD: 0.1 },
  },
};

/** 완주한 판에만 붙는 기록. max는 MAX COMBO, perfect는 PERFECT PLAY */
export type Feat = "max" | "perfect";
export const FEATS: Record<Feat, { name: string; line: string }> = {
  max: { name: "MAX COMBO", line: "모든 음을 끊김 없이 연주했습니다" },
  perfect: { name: "PERFECT PLAY", line: "완벽한 연주였습니다" },
};

/** 모든 난이도 공통 인내심 규칙. */
export const GAUGE_DELTA = { PERFECT: 2, GREAT: 1, GOOD: 0, WRONG: -8, MISS: -10, EXTRA: -2 } as const;
export const START_GAUGE = 70;
export const WEIGHT: Record<Judgment, number> = { PERFECT: 1, GREAT: 0.8, GOOD: 0.5, WRONG: 0, MISS: 0 };

export const gradeOf = (score: number): Grade => (score >= 95000 ? "S" : score >= 90000 ? "A" : score >= 80000 ? "B" : score >= 70000 ? "C" : score >= 60000 ? "D" : "F");
