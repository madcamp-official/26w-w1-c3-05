import { useState } from "react";
import type { Account } from "../account/useAccount";
import { SettingsDialog } from "../account/SettingsDialog";
import type { PreferenceState } from "../account/usePreferences";
import { AuthForm, type AuthMode } from "../account/AuthForm";

type Props = { account: Account; settings: PreferenceState; onPlay: () => void; onGuest: () => void; onPractice: () => void; onRanking: () => void };

/** UI-01 타이틀과 계정 진입. */
export function Title({ account, settings, onPlay, onGuest, onPractice, onRanking }: Props) {
  const [mode, setMode] = useState<AuthMode | "settings" | null>(null);
  return (
    <main className="title">
      <div className="title-toolbar">
        {account.checking ? <span className="title-account">계정 확인 중…</span> : account.user ? (
          <span className="title-account">{account.user.nickname} 님</span>
        ) : (
          <>
            <span className="title-account title-guest-name">{settings.preferences.guestNickname}</span>
            <button className="title-login" onClick={() => setMode("login")}>로그인</button>
            <button className="title-signup" onClick={() => setMode("signup")}>회원가입</button>
          </>
        )}
        <button className="title-settings" aria-label="설정" title="설정" disabled={account.checking} onClick={() => setMode("settings")}><span aria-hidden="true">⚙</span></button>
      </div>
      <header>
        <h1><i>MAD</i>chestra</h1>
        <p>틀리는 순간, 모두가 쳐다봅니다</p>
      </header>
      <div className="title-menu">
        {account.sessionError && <p className="title-note" role="status">계정을 확인하지 못했어요. 다시 로그인하거나 게스트로 진행할 수 있습니다.</p>}
        <nav aria-label="메뉴">
          <button className="primary" onClick={account.user ? onPlay : onGuest}>{account.user ? "게임 시작" : "게스트로 게임 시작"}</button>
          <button onClick={onPractice}>연습하기</button>
          <button onClick={onRanking}>랭킹 보기</button>
        </nav>
        {account.user ? <button className="title-guest-link" onClick={onGuest}>게스트로 게임 시작 · 랭킹 제외</button> : <p className="title-note">게스트 연주는 랭킹에 반영되지 않습니다. 랭킹 조회는 가능해요.</p>}
      </div>
      {mode === "settings" && <SettingsDialog account={account} settings={settings} onClose={() => setMode(null)} />}
      {mode && mode !== "settings" && <AuthForm key={mode} mode={mode} onMode={setMode} account={account} onClose={() => setMode(null)} />}
    </main>
  );
}
