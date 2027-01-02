import { useCallback, useEffect, useState } from "react";
import { useAccount } from "./account/useAccount";
import { Backdrop } from "./pages/Backdrop";
import { CastSheet } from "./pages/CastSheet";
import { Ranking } from "./pages/Ranking";
import { ScenePrototype } from "./pages/ScenePrototype";
import { Title } from "./pages/Title";
import "./theme.css";
import "./pages/Front.css";

/** 주소로 화면을 나눈다. 뒤로 가기와 새로고침이 그대로 동작한다. */
export function App() {
  const account = useAccount();
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const go = useCallback((to: string) => {
    window.history.pushState(null, "", to);
    setPath(to);
  }, []);
  const home = useCallback(() => go("/"), [go]);

  const query = new URLSearchParams(window.location.search);
  if (query.has("cast")) return <CastSheet />;
  // /?t=3.2 처럼 개발용 값이 붙은 기존 주소는 그대로 연주 화면을 연다
  if (path === "/play" || (path === "/" && query.size > 0)) return <ScenePrototype onExit={home} />;
  if (path === "/practice") return <ScenePrototype key="practice" practice onExit={home} />;
  const ranking = path === "/ranking";
  return (
    <>
      <Backdrop staring={!ranking} />
      {ranking ? <Ranking onBack={home} /> : <Title account={account} onPlay={() => go("/play")} onPractice={() => go("/practice")} onRanking={() => go("/ranking")} />}
    </>
  );
}
