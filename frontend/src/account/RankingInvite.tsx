import { useState } from "react";
import { AccountDialog } from "./AccountDialog";
import { AuthForm, type AuthMode } from "./AuthForm";
import type { Account } from "./useAccount";

/** 게스트가 결과 창에서 랭킹 등록을 누르면 뜨는 안내. 로그인이나 회원가입으로 이어 준다. */
export function RankingInvite({ account, onMember, onClose }: {
  account: Account;
  /** 로그인하거나 가입해서 회원이 됐을 때. 방금 연주가 그 계정으로 등록된다 */
  onMember: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<AuthMode | null>(null);
  if (mode) {
    return <AuthForm key={mode} mode={mode} onMode={setMode} account={account} onClose={() => setMode(null)}
      onDone={onMember} />;
  }
  return (
    <AccountDialog title="랭킹 등록" onClose={onClose}>
      <p className="account-intro">
        랭킹 등록은 회원만 할 수 있어요. 로그인하거나 가입하면 방금 연주를 바로 랭킹에 올려 드려요.
      </p>
      <div className="invite-actions">
        <button type="button" className="account-primary" onClick={() => setMode("login")}>로그인</button>
        <button type="button" className="account-primary" onClick={() => setMode("signup")}>회원가입</button>
        <button type="button" className="settings-secondary" onClick={onClose}>나중에 하기</button>
      </div>
    </AccountDialog>
  );
}
