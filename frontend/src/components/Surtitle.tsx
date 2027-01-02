import { FEATS, type Feat } from "../game/judgment/rules";
import "./Surtitle.css";

/** 커튼콜 동안 무대 위쪽에 뜨는 공연장 자막판 */
export function Surtitle({ feat }: { feat: Feat }) {
  return (
    <div className="surtitle" data-feat={feat} role="status">
      <b>{FEATS[feat].name}</b>
      <small>{FEATS[feat].line}</small>
    </div>
  );
}
