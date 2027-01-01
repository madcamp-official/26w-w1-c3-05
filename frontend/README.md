# MADchestra 프론트엔드

React + Vite + TypeScript + React Three Fiber. 지금은 무대 배치와 단원 동작, 1인칭 바이올린 연주를 확인하는 3D 프로토타입만 있다.

## 실행

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173
npm test        # 손이 악기에 닿는지, 모든 자리가 화면에 들어오는지 검사
npm run build
```

`?t=13.2&gauge=10&view=top&violins=8`처럼 주소에 값을 붙이면 특정 순간의 자세를 고정해서 볼 수 있다. `?cast=1`은 단원 외모를 한 화면에서 비교하고, `&back=1`을 더하면 뒷모습을 보여준다. `?stats=1`은 탭 제목에 그리기 호출 수를 보여준다.

A S D F J K L을 한 번 치면 도~시를 연주한다. 누른 순간만 쓰고, 음 길이는 키를 얼마나 누르는지와 상관없이 정해진다.

## 3D 코드 구조

| 파일 | 역할 |
|---|---|
| `src/game/scene/rig/MusicianRig.ts` | 모든 단원이 함께 쓰는 뼈대. 앉기, 서기, 팔 IK, 손가락 |
| `src/game/scene/rig/appearance.ts` | 머리 모양, 수염, 안경, 나비넥타이, 얼굴형, 키 |
| `src/game/score/keys.ts` | 일곱 키의 음과 바이올린 운지 |
| `src/game/scene/rig/ViolinPlayer.ts` | 바이올린 연주 동작. 단원은 악보로, 나(`self`)는 키 입력으로 움직인다. 다른 악기는 이 파일처럼 하나씩 추가한다 |
| `src/game/scene/rig/StandInPlayer.ts` | 배치용 임시 연주자(플루트, 피아노, 마림바, 팀파니, 지휘자). 악기별 클래스가 완성되면 하나씩 바꾼다 |
| `src/game/scene/rig/posture.ts` | 상체 흔들림과 쳐다보기. 모든 연주자가 함께 쓴다 |
| `src/game/scene/layout.ts` | 단원 11명과 지휘자의 자리와 외모, 내 눈높이, 무대 크기 |
| `src/game/scene/rig/bowing.ts` | 음표 데이터를 활 움직임과 운지로 바꾼다 |
| `src/game/scene/rig/gaze.ts` | 인내심 구간별 시선 규칙 |
| `src/game/scene/props/` | 코드로 만든 악기, 의자, 보면대, 공연장과 객석 |
| `src/game/score/canonDemo.ts` | 동작 확인용 임시 악보 |
| `src/game/audio/violinSynth.ts` | 싱크 확인용 임시 음색 |

## 에셋 출처

| 파일 | 원본 | 라이선스 | 변경 |
|---|---|---|---|
| `public/models/musician-man.glb` | [Business Man](https://poly.pizza/m/JFrLIKqvCH), Quaternius | CC0 | 쓰지 않는 애니메이션 24개 제거 |
| `public/models/musician-woman.glb` | [Suit](https://poly.pizza/m/sOUciDsoVV), Quaternius | CC BY | 쓰지 않는 애니메이션 24개 제거, 색 변경 |

CC BY 에셋은 게임 안에도 출처를 보여줘야 한다. 크레딧 화면에 넣을 문구: `Suit by Quaternius [CC-BY] via Poly Pizza`
