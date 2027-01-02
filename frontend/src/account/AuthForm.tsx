import { useState, type FormEvent } from "react";
import { errorMessage, normalizeNickname, validNickname } from "../api/auth";
import type { Account } from "./useAccount";
import { AccountDialog } from "./AccountDialog";

export type AuthMode = "signup" | "login";

export function AuthForm({ account, mode, onMode, onClose, onDone = onClose }: {
  account: Account; mode: AuthMode; onMode: (mode: AuthMode) => void; onClose: () => void;
  /** 로그인이나 가입에 성공했을 때. 없으면 창만 닫는다 */
  onDone?: () => void;
}) {
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signingUp = mode === "signup";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (signingUp && !validNickname(nickname)) {
      setError("닉네임은 한글, 영문, 숫자, 밑줄로 2~12자까지 입력해 주세요.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (signingUp) await account.signUp({ login_id: id, password, nickname: normalizeNickname(nickname) });
      else await account.signIn({ login_id: id, password });
      onDone();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <AccountDialog title={signingUp ? "회원가입" : "로그인"} onClose={onClose} busy={busy}>
      <p className="account-intro">{signingUp ? "나만의 이름으로 MADchestra의 단원이 되어 보세요." : "다시 만나서 반가워요."}</p>
      <form className="account-form" onSubmit={submit}>
        <label>아이디
          <input autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={4} maxLength={20}
            pattern="[a-z0-9_]{4,20}" title="영문 소문자, 숫자, 밑줄 4~20자"
            placeholder="아이디 입력" value={id} onChange={e => setId(e.target.value)} disabled={busy} />
          {signingUp && <small>영문 소문자 · 숫자 · 밑줄 4~20자</small>}
        </label>
        <label>비밀번호
          <input type="password" autoComplete={signingUp ? "new-password" : "current-password"}
            required minLength={8} maxLength={64} placeholder="비밀번호 입력" value={password}
            onChange={e => setPassword(e.target.value)} disabled={busy} />
          {signingUp && <small>8~64자</small>}
        </label>
        {signingUp && <label>닉네임
          <input autoComplete="nickname" required maxLength={12} placeholder="닉네임 입력" value={nickname}
            onChange={e => setNickname(e.target.value)} disabled={busy} />
          <small>한글 · 영문 · 숫자 · 밑줄 2~12자</small>
        </label>}
        {error && <p role="alert" className="account-error">{error}</p>}
        <button type="submit" className="account-primary" disabled={busy}>{busy ? "처리 중…" : signingUp ? "가입하기" : "로그인"}</button>
      </form>
      <footer className="account-footer">
        {signingUp ? "이미 계정이 있나요?" : "아직 계정이 없나요?"}
        <button type="button" className="account-link" disabled={busy} onClick={() => onMode(signingUp ? "login" : "signup")}>
          {signingUp ? "로그인" : "회원가입"}
        </button>
      </footer>
    </AccountDialog>
  );
}
