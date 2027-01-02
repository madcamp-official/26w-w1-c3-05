import type { Difficulty } from "../game/judgment/rules";

export type Instrument = "flute" | "violin" | "piano" | "marimba";

/** API 명세서 API-07의 RankingItem */
export type RankingItem = {
  rank: number;
  nickname: string;
  instrument: Instrument;
  difficulty: Difficulty;
  score: number;
  accuracy: number;
  max_combo: number;
  played_at: string;
};

export type LeaderboardPage = { items: RankingItem[]; page: number; size: number; total: number };

export type LeaderboardQuery = { difficulty: Difficulty; instrument: Instrument | null; page: number; size: number };

export function leaderboardUrl({ difficulty, instrument, page, size }: LeaderboardQuery): string {
  const params = new URLSearchParams({ difficulty, page: String(page), size: String(size) });
  // 전체 악기는 all이나 빈 문자열을 보내지 않고 생략한다
  if (instrument) params.set("instrument", instrument);
  return `/api/leaderboard?${params}`;
}

export async function fetchLeaderboard(query: LeaderboardQuery, signal: AbortSignal): Promise<LeaderboardPage> {
  const response = await fetch(leaderboardUrl(query), { signal });
  if (!response.ok) throw new Error(`랭킹 조회 실패: ${response.status}`);
  return response.json();
}
