# MADchestra 프론트엔드

React + Vite + TypeScript + React Three Fiber. 지금은 3D 공연장에서 바이올린, 플루트, 팀파니, 큰북·심벌즈로 캐논 전곡을 연주하고 판정까지 받는 프로토타입이다.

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

- Space로 시작한다. 악보 맨 앞의 쉬는 마디를 판정선이 지나가는 동안 4 3 2 1을 세고 첫 음이 나온다. ESC는 일시정지다.
- A S D F J K L이 도~시다. 옥타브는 따지지 않는다. 같은 D 키를 쳐도 악보에 높은 미가 있으면 높은 미가 난다.
- 악기는 시작하기 전에 고른다(`?play=flute`, `?play=timpani`, `?play=percussion`으로 바로 열 수도 있다). 플루트는 S D F J K L이 솔 라 시 도 레 미이고, 바이올린 선율은 전부 자동으로 연주되며 합주에서는 플루트를 뺀다. 1인칭 플루트 모습은 아직 없다. 팀파니는 D F J K가 솔 라 도 파 북이고, 바이올린 선율은 전부 자동으로 연주된다. 롤은 한 번 누르면 음 길이만큼 굴린다. 왼쪽 두 북은 왼손, 오른쪽 두 북은 오른손으로 치는 모습이 1인칭으로 보인다. 큰북·심벌즈는 F(쿵)와 J(챙) 두 키이고, 음표가 화면 가운데의 가로 레인을 따라 오른쪽에서 온다. 두 개가 겹친 음표는 함께 친다. 1인칭 큰북과 심벌 모습은 아직 없다.
- 음을 놓치면 짧은 삑 소리가 나고, 다른 키를 치면 그 음이 어긋난 삑사리로 난다.
- 누른 순간만 판정하고, 음 길이는 악보를 따른다. 곡 밖에서 치면 가운데 옥타브가 난다.
- 쉬움은 첫째·셋째 박을 8분음표 둘, 둘째·넷째 박을 4분음표 하나로 친다. 보통은 8분음표 자리를 모두 친다. 치지 않는 음은 조금 작은 소리로 자동 연주된다. 어려움은 원본 악보를 모두 친다.
- 판정 범위, 인내심 증감, 점수, 등급은 `src/game/judgment/rules.ts`에 모여 있고 `docs/planning/기능명세서.md`를 따른다.
- 곡을 끝까지 마치면 커튼콜이다. 레인 판이 잠깐 내려가고 단원이 일어나 객석에 인사하며, 2.6초 뒤 결과가 뜬다(Space나 ESC로 바로 띄울 수 있다). 박수와 함성, 일어서는 관객 수는 등급에 따라 다르고, 인내심이 낮을수록 나를 돌아보며 인사하는 단원이 많다. 게임 오버 때는 하지 않는다. 확인용 패널에서 등급별로 미리 볼 수 있다.
- 서버 저장은 아직 연결하지 않았다. 보낼 판정 배열은 `Judge.judgments`에 쌓인다.

## 3D 코드 구조

| 파일 | 역할 |
|---|---|
| `src/game/scene/rig/MusicianRig.ts` | 모든 단원이 함께 쓰는 뼈대. 앉기, 서기, 팔 IK, 손가락 |
| `src/game/scene/rig/appearance.ts` | 머리 모양, 수염, 안경, 나비넥타이, 얼굴형, 키 |
| `src/game/score/canonInC.ts` | 캐논 33마디의 음표 데이터와 빠르기(♩=66), 줄 나눔 |
| `src/game/score/canonPercussion.ts` | 큰북·심벌즈의 난이도별 악보. 원곡에 타악기가 없어 새로 썼다. 가로 레인은 `components/BandNotes.tsx` |
| `src/game/score/canonTimpani.ts` | 팀파니의 네 키와 난이도별 악보. 캐논의 저음 진행으로 새로 썼다 |
| `src/game/score/canonFlute.ts` | 플루트의 여섯 키와 난이도별 악보. "미 레 도 시 라 솔 라 시" 주제와 그 변주 |
| `src/game/instruments.ts` | 연주할 수 있는 악기마다의 키, 악보, 대신 연주해 주는 음 |
| `src/game/score/keys.ts` | 여덟 키의 음과 바이올린 운지 |
| `src/game/score/backing.ts` | 시작 전 박 세기 |
| `public/audio/violin/soft.mp3`, `public/audio/violin/cc0.mp3`, `public/audio/canon/violin.mp3`, `src/game/audio/violinSamples.ts` | 키를 칠 때 내는 바이올린 음. 부드러운 녹음(CC0, 기본), 센 녹음(CC0), 팀 녹음에서 분리한 것 중에 고른다 |
| `public/audio/canon/backing.mp3` | 다른 악기(피아노, 마림바, 플루트, 베이스)의 합주. `data/`의 V1 녹음에서 악기 음을 뽑아 이 악보에 맞췄다(화음은 두 박마다 바뀐다). 플루트를 불 때는 플루트를 뺀 `backing-noflute.mp3`를 튼다 |
| `scripts/make_backing.py` | 위 합주를 다시 만드는 스크립트 |
| `src/game/judgment/` | 판정과 점수 계산. 화면이나 소리와 분리돼 있다 |
| `src/game/usePerformance.ts` | 시작, 키 입력, 일시정지, 종료 흐름 |
| `src/game/curtain.ts`, `src/game/scene/rig/takeBow.ts` | 커튼콜의 등급별 반응과 시간표, 단원의 인사 자세 |
| `public/audio/applause/`, `scripts/make_applause.py` | 박수와 함성(CC0). 출처는 폴더의 `SOURCE.md` |
| `src/components/ScoreSheet.tsx` | VexFlow로 그리는 두 줄 악보와 판정선 |
| `src/components/Hud.tsx` | 공연 중 상단 표시: 점수와 콤보, 인내심 게이지, 곡 진행률, 일시정지 |
| `src/game/scene/rig/ViolinPlayer.ts` | 바이올린 연주 동작. 단원은 악보로, 나(`self`)는 키 입력으로 움직인다. 다른 악기는 이 파일처럼 하나씩 추가한다 |
| `src/game/scene/rig/TimpaniPlayer.ts` | 팀파니를 치는 내 팔과 북 네 개. 모양은 `props/timpaniModel.ts` |
| `src/game/scene/rig/StandInPlayer.ts` | 배치용 임시 연주자(플루트, 피아노, 마림바, 팀파니, 지휘자). 악기별 클래스가 완성되면 하나씩 바꾼다 |
| `src/game/scene/rig/posture.ts` | 상체 흔들림과 쳐다보기. 모든 연주자가 함께 쓴다 |
| `src/game/scene/layout.ts` | 단원 11명과 지휘자의 자리와 외모, 내 눈높이, 무대 크기 |
| `src/game/scene/rig/bowing.ts` | 음표 데이터를 활 움직임과 운지로 바꾼다 |
| `src/game/scene/rig/gaze.ts` | 인내심 구간별 시선 규칙 |
| `src/game/scene/props/` | 코드로 만든 악기, 의자, 보면대, 공연장과 객석 |
| `src/game/audio/violinSynth.ts` | 싱크 확인용 임시 음색 |

## 에셋 출처

| 파일 | 원본 | 라이선스 | 변경 |
|---|---|---|---|
| `public/audio/flute/cc0.mp3` | [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) Flute, Versilian Studios | CC0 | 솔~미 6음으로 옮기고 크기를 고르게 함 |
| `public/audio/percussion/cc0.mp3` | [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) 큰북·서스펜디드 심벌, Versilian Studios | CC0 | 크기를 맞춰 한 파일로 이음 |
| `public/audio/timpani/cc0.mp3` | [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) Timpani, Versilian Studios | CC0 | 솔·라·도·파로 옮기고 한 파일로 이음 |
| `public/audio/violin/soft.mp3` | [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) Solo Violin, Versilian Studios | CC0 | 13음으로 옮기고 음정과 크기를 고르게 함 |
| `public/audio/violin/cc0.mp3` | [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) Solo Violin, Versilian Studios | CC0 | 13음으로 옮기고 한 파일로 이음 |
| `public/models/musician-man.glb` | [Business Man](https://poly.pizza/m/JFrLIKqvCH), Quaternius | CC0 | 쓰지 않는 애니메이션 24개 제거 |
| `public/models/musician-woman.glb` | [Suit](https://poly.pizza/m/sOUciDsoVV), Quaternius | CC BY | 쓰지 않는 애니메이션 24개 제거, 색 변경 |

CC BY 에셋은 게임 안에도 출처를 보여줘야 한다. 크레딧 화면에 넣을 문구: `Suit by Quaternius [CC-BY] via Poly Pizza`
