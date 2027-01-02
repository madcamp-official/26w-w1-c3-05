import { useEffect, useRef, type ReactNode } from "react";

/** 브라우저 기본 dialog로 배경 포커스와 키보드를 차단한다. */
export function AccountDialog({ title, onClose, busy = false, children }: {
  title: string; onClose: () => void; busy?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className="account-dialog" aria-labelledby="account-dialog-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={event => { if (event.target === ref.current && !busy) onClose(); }}>
      <section className="account-paper">
        <header className="account-heading">
          <h2 id="account-dialog-title">{title}</h2>
          <button className="account-close" type="button" aria-label="닫기" onClick={onClose} disabled={busy}>×</button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
