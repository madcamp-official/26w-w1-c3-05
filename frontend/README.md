# 프론트엔드

React + Vite + TypeScript + React Three Fiber. 지금은 3D 공연장에서 바이올린으로 캐논을 합주와 함께 연주하고 판정까지 받는 프로토타입이다.

## 실행

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173
npm test        # 악보와 판정, 손이 악기에 닿는지, 모든 자리가 화면에 들어오는지 검사
npm run build
```

`?t=13.2&gauge=10&view=top&violins=8`처럼 주소에 값을 붙이면 특정 순간의 자세를 고정해서 볼 수 있다. `?cast=1`은 단원 외모를 한 화면에서 비교하고, `&back=1`을 더하면 뒷모습을 보여준다. `?stats=1`은 탭 제목에 그리기 호출 수를 보여준다.

## 연주

- Space로 시작한다. 합주가 바로 시작되고, 둘째 마디에서 4 3 2 1을 센 뒤 셋째 마디부터 바이올린이 들어온다. ESC는 일시정지다.
- A S D F J K L이 도~시다(D장조라 도와 파는 샵). 옥타브는 따지지 않는다. 같은 D 키를 쳐도 악보에 높은 미가 있으면 높은 미가 난다.
- 난이도를 고르면 악보(57·77·97음)와 판정이 함께 바뀐다.
- 피아노·마림바·플루트·현악은 녹음(`public/audio/canon-v1`, 팀에서 만든 V1 Grand Hall)이 연주한다. 바이올린은 같은 녹음에서 분리해, 키를 맞게 칠 때만 크게 난다.
- 누른 순간만 판정하고, 음 길이는 악보를 따른다. 곡 밖에서 치면 가운데 옥타브가 난다.
- 판정 범위, 인내심 증감, 점수, 등급은 `src/game/judgment/rules.ts`에 모여 있고 `docs/planning/기능명세서.md`를 따른다.
- 서버 저장은 아직 연결하지 않았다. 보낼 판정 배열은 `Judge.judgments`에 쌓인다.

## 3D 코드 구조

| 파일 | 역할 |
|---|---|
| `src/game/scene/rig/MusicianRig.ts` | 모든 단원이 함께 쓰는 뼈대. 앉기, 서기, 팔 IK, 손가락 |
| `src/game/scene/rig/appearance.ts` | 머리 모양, 수염, 안경, 나비넥타이, 얼굴형, 키 |
| `src/game/score/canon.ts` | 캐논 17마디의 난이도별 바이올린 음표와 빠르기(♩=72), 줄 나눔 |
| `src/game/score/keys.ts` | 일곱 키의 음과 바이올린 운지 |
| `src/game/judgment/` | 판정과 점수 계산. 화면이나 소리와 분리돼 있다 |
| `src/game/usePerformance.ts` | 시작, 키 입력, 일시정지, 종료 흐름 |
| `src/components/ScoreSheet.tsx` | VexFlow로 그리는 두 줄 악보와 판정선 |
| `src/components/Hud.tsx` | 공연 중 상단 표시: 점수와 콤보, 인내심 게이지, 곡 진행률, 일시정지 |
| `src/game/scene/rig/ViolinPlayer.ts` | 바이올린 연주 동작. 단원은 악보로, 나(`self`)는 키 입력으로 움직인다. 다른 악기는 이 파일처럼 하나씩 추가한다 |
| `src/game/scene/rig/StandInPlayer.ts` | 배치용 임시 연주자(플루트, 피아노, 마림바, 팀파니, 지휘자). 악기별 클래스가 완성되면 하나씩 바꾼다 |
| `src/game/scene/rig/posture.ts` | 상체 흔들림과 쳐다보기. 모든 연주자가 함께 쓴다 |
| `src/game/scene/layout.ts` | 단원 11명과 지휘자의 자리와 외모, 내 눈높이, 무대 크기 |
| `src/game/scene/rig/bowing.ts` | 음표 데이터를 활 움직임과 운지로 바꾼다 |
| `src/game/scene/rig/gaze.ts` | 인내심 구간별 시선 규칙 |
| `src/game/scene/props/` | 코드로 만든 악기, 의자, 보면대, 공연장과 객석 |
| `src/game/audio/violinSynth.ts` | 녹음 합주 재생과 바이올린 한 음씩 내기, 실수음 |
| `src/game/audio/samples.ts` | 녹음에서 바이올린 분리, 음 고르기와 늘이기 |

## 에셋 출처

| 파일 | 원본 | 라이선스 | 변경 |
|---|---|---|---|
| `public/models/musician-man.glb` | [Business Man](https://poly.pizza/m/JFrLIKqvCH), Quaternius | CC0 | 쓰지 않는 애니메이션 24개 제거 |
| `public/models/musician-woman.glb` | [Suit](https://poly.pizza/m/sOUciDsoVV), Quaternius | CC BY | 쓰지 않는 애니메이션 24개 제거, 색 변경 |

CC BY 에셋은 게임 안에도 출처를 보여줘야 한다. 크레딧 화면에 넣을 문구: `Suit by Quaternius [CC-BY] via Poly Pizza`
