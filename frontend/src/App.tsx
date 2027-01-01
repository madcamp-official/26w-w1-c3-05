import { CastSheet } from "./pages/CastSheet";
import { ScenePrototype } from "./pages/ScenePrototype";

/** 지금은 3D 확인용 화면만 띄운다. 타이틀 등 실제 화면이 생기면 여기서 나눈다. */
export const App = () => (new URLSearchParams(window.location.search).has("cast") ? <CastSheet /> : <ScenePrototype />);
