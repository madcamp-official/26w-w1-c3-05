/** 기능명세서 3번의 인내심 구간 */
export type Mood = "immersed" | "calm" | "suspicious" | "annoyed" | "limit" | "over";

export function moodOf(gauge: number): Mood {
  if (gauge <= 0) return "over";
  if (gauge < 20) return "limit";
  if (gauge < 40) return "annoyed";
  if (gauge < 60) return "suspicious";
  if (gauge < 80) return "calm";
  return "immersed";
}

export const MOOD_LABEL: Record<Mood, string> = {
  immersed: "완벽한 합주",
  calm: "평화로운 합주",
  suspicious: "의심",
  annoyed: "불만",
  limit: "인내심 한계",
  over: "게임 오버",
};

/** 사용자를 얼마나 쳐다볼지(0~1). phase는 단원마다 달라서 시선이 한꺼번에 움직이지 않는다. */
export function stareAmount(mood: Mood, time: number, phase: number): number {
  const cycle = (period: number) => ((time + phase * period) % period) / period;
  switch (mood) {
    case "immersed":
    case "calm":
      return 0;
    case "suspicious":
      return cycle(6) < 0.3 ? 0.5 : 0;
    case "annoyed":
      return cycle(5) < 0.5 ? 1 : 0;
    case "limit":
    case "over":
      return 1;
  }
}
