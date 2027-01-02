// 저장이 비활성화된 브라우저에서도 현재 탭의 게임은 계속 진행할 수 있다.
export function readStorage(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* 현재 탭의 상태는 유지한다. */ }
}
