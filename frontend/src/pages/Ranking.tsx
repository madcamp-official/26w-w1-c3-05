import { useEffect, useState } from "react";
import { type Instrument, type LeaderboardPage, fetchLeaderboard } from "../api/leaderboard";
import { type Difficulty, RULES } from "../game/judgment/rules";

const PAGE_SIZE = 10;
const INSTRUMENTS: Record<Instrument, string> = { violin: "바이올린", flute: "플루트", piano: "피아노", marimba: "마림바" };

type Filter = { difficulty: Difficulty; instrument: Instrument | null; page: number };

/** UI-10 랭킹. 난이도별 전체·악기별 순위를 프로그램북 속지에 보여준다. */
export function Ranking({ onBack }: { onBack: () => void }) {
  const [filter, setFilter] = useState<Filter>({ difficulty: "normal", instrument: null, page: 1 });
  const [data, setData] = useState<LeaderboardPage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setState("loading");
    fetchLeaderboard({ ...filter, size: PAGE_SIZE }, request.signal)
      .then((page) => {
        setData(page);
        setState("ready");
      })
      .catch((error) => {
        if (request.signal.aborted) return;
        console.error(error);
        setState("failed");
      });
    return () => request.abort();
  }, [filter, attempt]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === "Escape" && onBack();
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onBack]);

  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  return (
    <main className="ranking">
      <div className="ranking-page">
        <header>
          <h1>랭킹</h1>
          <p className="ranking-member-note">회원 실전 기록</p>
          <div className="ranking-levels" role="group" aria-label="난이도">
            {(Object.keys(RULES) as Difficulty[]).map((id) => (
              <button key={id} aria-pressed={filter.difficulty === id} onClick={() => setFilter({ ...filter, difficulty: id, page: 1 })}>
                {RULES[id].label}
              </button>
            ))}
          </div>
        </header>
        <div className="ranking-instruments" role="group" aria-label="악기">
          {([null, ...Object.keys(INSTRUMENTS)] as (Instrument | null)[]).map((id) => (
            <button key={id ?? "all"} aria-pressed={filter.instrument === id} onClick={() => setFilter({ ...filter, instrument: id, page: 1 })}>
              {id ? INSTRUMENTS[id] : "전체 악기"}
            </button>
          ))}
        </div>

        <div className="ranking-body" aria-busy={state === "loading"}>
          {state === "failed" ? (
            <div className="ranking-note" role="alert">
              <p>랭킹을 불러오지 못했어요.</p>
              <button onClick={() => setAttempt(attempt + 1)}>다시 불러오기</button>
            </div>
          ) : !data ? (
            <p className="ranking-note">불러오는 중</p>
          ) : data.items.length === 0 ? (
            <p className="ranking-note">아직 이 무대를 끝까지 마친 사람이 없어요.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th scope="col">순위</th>
                  <th scope="col">닉네임</th>
                  <th scope="col">악기</th>
                  <th scope="col">최대 콤보</th>
                  <th scope="col">정확도</th>
                  <th scope="col">점수</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.rank} data-top={item.rank <= 3 || undefined}>
                    <td>{item.rank}</td>
                    <th scope="row">{item.nickname}</th>
                    <td>{INSTRUMENTS[item.instrument]}</td>
                    <td>{item.max_combo.toLocaleString()}</td>
                    <td>{item.accuracy.toFixed(1)}%</td>
                    <td>{item.score.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <footer>
          <button onClick={onBack}>처음 화면으로</button>
          {state !== "failed" && pages > 1 && (
            <div className="ranking-pager">
              <button disabled={filter.page <= 1} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>
                이전
              </button>
              <span>
                {filter.page} / {pages}
              </span>
              <button disabled={filter.page >= pages} onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>
                다음
              </button>
            </div>
          )}
        </footer>
      </div>
    </main>
  );
}
