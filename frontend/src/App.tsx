import { useCallback, useEffect, useState } from "react";
import { usePreferences } from "./account/usePreferences";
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
  const settings = usePreferences();
  const { volume, backingVolume, guestNickname } = settings.preferences;
  const [location, setLocation] = useState(window.location.pathname + window.location.search);
  const path = location.split("?")[0];
  useEffect(() => {
    const sync = () => setLocation(window.location.pathname + window.location.search);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const go = useCallback((to: string) => {
    window.history.pushState(null, "", to);
    setLocation(to);
  }, []);
  const home = useCallback(() => go("/"), [go]);

  /** 게스트로 연주하던 화면에 그대로 남아 회원 연주로 바꾼다 */
  const becomeMember = useCallback(() => {
    window.history.replaceState(null, "", "/play");
    setLocation("/play");
  }, []);

  const query = new URLSearchParams(location.split("?")[1]);
  if (query.has("cast")) return <CastSheet />;
  // /?t=3.2 처럼 개발용 값이 붙은 기존 주소는 그대로 연주 화면을 연다
  if (path === "/play" || (path === "/" && query.size > 0)) return <ScenePrototype account={account} onMember={becomeMember} guest={query.has("guest") || !account.user} guestNickname={guestNickname} volume={volume} backingVolume={backingVolume} onExit={home} />;
  if (path === "/practice") return <ScenePrototype key="practice" practice volume={volume} backingVolume={backingVolume} onExit={home} />;
  const ranking = path === "/ranking";
  return (
    <>
      <Backdrop staring={!ranking} />
      {ranking ? <Ranking onBack={home} /> : <Title account={account} settings={settings} onPlay={() => go("/play")} onGuest={() => go("/play?guest=1")} onPractice={() => go("/practice")} onRanking={() => go("/ranking")} />}
    </>
  );
}
