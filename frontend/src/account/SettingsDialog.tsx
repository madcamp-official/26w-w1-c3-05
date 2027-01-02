import { useState, type FormEvent } from "react";
import { ApiError, errorMessage, logout, normalizeNickname, updateNickname, validNickname } from "../api/auth";
import { AccountDialog } from "./AccountDialog";
import type { Account } from "./useAccount";
import type { PreferenceState } from "./usePreferences";

export function SettingsDialog({ account, settings, onClose }: {
  account: Account; settings: PreferenceState; onClose: () => void;
}) {
  const { preferences, update } = settings;
  const [nickname, setNickname] = useState(account.user?.nickname ?? preferences.guestNickname);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const member = Boolean(account.user);
  async function saveNickname(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFeedback("");
    setError("");
    if (!validNickname(nickname)) {
      setError("닉네임은 한글, 영문, 숫자, 밑줄로 2~12자까지 입력해 주세요.");
      return;
    }
    const name = normalizeNickname(nickname);
    setBusy(true);
    try {
      if (member && account.token) {
        const { user } = await updateNickname(account.token, name);
        account.setUser(user);
        setNickname(user.nickname);
      } else {
        update({ guestNickname: name });
        setNickname(name);
      }
      setFeedback("닉네임을 변경했어요.");
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  async function signOut() {
    if (busy || !account.token) return;
    setBusy(true);
    setError("");
    try {
      await logout(account.token);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setError(errorMessage(err));
        setBusy(false);
        return;
      }
    }
    account.clear();
    onClose();
  }

  return (
    <AccountDialog title="설정" onClose={onClose} busy={busy}>
      <section className="settings-section">
        <div className="settings-account">
          <h3>계정</h3>
          <span>{account.user ? account.user.login_id : "게스트"}</span>
        </div>
        <form className="account-form settings-name" onSubmit={saveNickname}>
          <div className="settings-name-field">
            <label htmlFor="settings-nickname">닉네임</label>
            <div className="settings-name-row">
              <input id="settings-nickname" autoComplete="nickname" required maxLength={12}
                value={nickname} onChange={e => { setNickname(e.target.value); setFeedback(""); }} disabled={busy} />
              <button className="settings-secondary" disabled={busy || normalizeNickname(nickname) === (account.user?.nickname ?? preferences.guestNickname)} type="submit">변경</button>
            </div>
            <small>{member ? "회원 닉네임은 공개 랭킹에도 표시됩니다." : "게스트 닉네임은 이 브라우저에만 저장됩니다."}</small>
          </div>
          {feedback && <p className="settings-feedback" role="status">{feedback}</p>}
          {error && <p className="account-error" role="alert">{error}</p>}
        </form>
      </section>
      <section className="settings-section">
        <div className="settings-account">
          <h3>소리</h3>
          <button className="account-link" type="button" onClick={() => update({ volume: 100, backingVolume: 100 })}>기본값</button>
        </div>
        <div className="account-form">
          <label className="settings-range">
            <span>전체 음량 <output>{preferences.volume}%</output></span>
            <input type="range" min="0" max="100" step="1" value={preferences.volume}
              onChange={e => update({ volume: Number(e.target.value) })} />
          </label>
          <label className="settings-range">
            <span>합주 음량 <output>{preferences.backingVolume}%</output></span>
            <input type="range" min="0" max="100" step="1" value={preferences.backingVolume}
              onChange={e => update({ backingVolume: Number(e.target.value) })} />
          </label>
          <small>음량은 다음 연주부터 적용되며 자동 저장됩니다.</small>
        </div>
      </section>
      <footer className="settings-actions">
        {member && <button type="button" className="settings-secondary" onClick={signOut} disabled={busy}>로그아웃</button>}
        <button type="button" className="account-primary" onClick={onClose} disabled={busy}>완료</button>
      </footer>
    </AccountDialog>
  );
}
