import { useState } from "react";
import { AccountDialog } from "./AccountDialog";
import { AuthForm, type AuthMode } from "./AuthForm";
import type { Account } from "./useAccount";

/** 게스트가 결과 창에서 랭킹 등록을 누르면 뜨는 안내. 로그인이나 회원가입으로 이어 준다. */
export function RankingInvite({ account, onMember, onReplay, onClose }: {
  account: Account;
  /** 로그인하거나 가입해서 회원이 됐을 때 */
  onMember: () => void;
  onReplay: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<AuthMode | null>(null);
  if (mode) {
    return <AuthForm key={mode} mode={mode} onMode={setMode} account={account} onClose={() => setMode(null)}
      onDone={() => { onMember(); setMode(null); }} />;
  }
  if (account.user) {
    return (
      <AccountDialog key="member" title="랭킹 등록" onClose={onClose}>
        <p className="account-intro">
          {account.user.nickname} 님, 반가워요. 방금 연주는 게스트로 해서 랭킹에 올릴 수 없어요. 회원으로 다시 연주해 주세요.
        </p>
        <div className="invite-actions">
          <button type="button" className="account-primary" onClick={onReplay}>회원으로 다시 연주</button>
          <button type="button" className="settings-secondary" onClick={onClose}>결과로 돌아가기</button>
        </div>
      </AccountDialog>
    );
  }
  return (
    <AccountDialog key="guest" title="랭킹 등록" onClose={onClose}>
      <p className="account-intro">
        랭킹 등록은 회원만 할 수 있어요. 게스트는 랭킹 보기만 가능하고, 방금 연주는 가입해도 등록되지 않아요.
      </p>
      <div className="invite-actions">
        <button type="button" className="account-primary" onClick={() => setMode("login")}>로그인</button>
        <button type="button" className="account-primary" onClick={() => setMode("signup")}>회원가입</button>
        <button type="button" className="settings-secondary" onClick={onClose}>나중에 하기</button>
      </div>
    </AccountDialog>
  );
}
