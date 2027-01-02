type Props = { onPlay: () => void; onPractice: () => void; onRanking: () => void };

/** UI-01 타이틀. 설정 화면이 생기면 메뉴에 추가한다. */
export function Title({ onPlay, onPractice, onRanking }: Props) {
  return (
    <main className="title">
      <header>
        <h1>
          <i>MAD</i>chestra
        </h1>
        <p>틀리는 순간, 모두가 쳐다봅니다</p>
      </header>
      <nav aria-label="메뉴">
        <button className="primary" onClick={onPlay}>
          메인 게임 시작
        </button>
        <button onClick={onPractice}>연습하기</button>
        <button onClick={onRanking}>랭킹 보기</button>
      </nav>
    </main>
  );
}
