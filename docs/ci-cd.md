# MADchestra CI/CD

캠프 VM은 VPN 내부에 있으므로 GitHub Actions가 VM으로 SSH 접속하는 대신, VM이 GitHub를 주기적으로 조회하는 pull 방식으로 배포한다. 기존 Cloudflare Tunnel과 nginx, FastAPI, SQLite Docker Compose 구조는 유지한다.

```
feature PR → GitHub Actions: backend · frontend · Compose 통합 테스트
PR → dev merge/push → CI (dev의 정확한 commit SHA)
                             ↑ 60초마다 조회 (HTTPS)
캠프 VM systemd timer → CI 성공 확인 → 격리된 release worktree에서 이미지 빌드
                       → nginx, backend 중지 → SQLite 백업
                       → backend 정상 확인 → nginx 정상 확인 → 배포 완료
                       → 실패 시 직전 release + DB 백업 복구
```

PR의 코드는 공유 GitHub-hosted runner에서만 실행된다. VM에는 self-hosted runner, SSH 키, 공개 포트, GitHub Secret을 추가할 필요가 없다. 다만 VM에서 GitHub 및 Docker 이미지/패키지 저장소로 나가는 HTTPS 연결은 필요하다.

## 1. GitHub에서

- `ci-cd` → `dev` PR을 검토 후 머지한다.
- 개발·통합·캠프 VM 배포의 기준 브랜치는 항상 `dev`다.
- 최종 제출/완료 때만 `dev` → `main` PR을 검토 후 머지한다. main의 CI는 최종 검증용이며 자동 배포를 트리거하지 않는다.
- 가능하면 조직 관리자에게 dev와 main의 직접 Push 제한 및 이 워크플로의 backend/frontend/deployment 성공 검사를 필수로 설정해 달라고 요청한다.
- **dev의 push CI가 성공한 정확한 커밋만 배포한다.** feature 브랜치, PR, main의 CI 성공만으로는 캠프 VM이 변경되지 않는다.

## 2. VM에서 최초 1회

캠프 VPN으로 VM에 접속한 뒤, Docker Engine과 Compose v2(`up --wait` 지원), Git, Python 3.10 이상, systemd가 설치되어 있고 현재 계정이 Docker에 접근할 수 있어야 한다. Cloudflare Tunnel은 기존 주소와 같은 포트(기본 8080)를 가리키도록 한다.

**새 서버라면** dev 병합 후:

```bash
git clone --branch dev --single-branch https://github.com/madcamp-official/26w-w1-c3-05.git
cd 26w-w1-c3-05
bash scripts/install_cicd.sh
journalctl -u madchestra-cicd.service -f
```

기존 서비스가 있다면 새 클론에서 바로 실행하지 말고 **기존 Compose 프로젝트명과 데이터 볼륨을 확인**한다. `docker compose ls`와 `docker volume ls`로 확인할 수 있다. 이전 Claude 자동 배포 타이머가 설치돼 있다면 운영 담당자가 먼저 중지해야 한다. 두 타이머를 동시에 사용하면 안 된다.

기존 Compose 스택을 인수하려면 현재 실행 중인 이미지가 체크아웃의 HEAD에서 만들어졌는지 확실하게 확인한 후 (실제 배포와 소스가 불일치하면 진행하지 않는다):

```bash
# 예시: 실제 프로젝트 이름과 포트로 치환
python3 scripts/deploy.py --project 26w-w1-c3-05 --port 8080 --adopt-current
DEPLOY_PROJECT=26w-w1-c3-05 ORCHESTRA_PORT=8080 bash scripts/install_cicd.sh
```

기존 스택의 Compose 이름을 그대로 사용해야 SQLite 볼륨이 유지된다. root의 `.env`는 유지되며, 포트가 다르면 설치와 수동 실행 양쪽에 실제 포트를 명시한다. VM 운영 폴더와 별도로 개발용 클론을 둔다.

## 3. 운영 / 장애 대응

| 목적 | 명령 |
|---|---|
| 상태 보기 | `cat .deploy/state.json` |
| 진행 중인 배포 로그 | `journalctl -u madchestra-cicd.service -f` |
| 타이머 상태 | `systemctl list-timers madchestra-cicd.timer` |
| 서비스 응답 확인 | `curl -fsS http://127.0.0.1:8080/api/health` |
| 자동 배포 중지 | `sudo systemctl stop madchestra-cicd.timer` |
| 다시 활성화 | `sudo systemctl start madchestra-cicd.timer` |
| 실패한 커밋 재시도 | `python3 /usr/local/libexec/madchestra-deploy.py --repo "$PWD" --project 실제프로젝트명 --port 8080 --retry` |

- 빌드는 실행 중 서비스와 분리하여 커밋별 이미지 태그를 생성한다. 빌드가 실패해도 기존 컨테이너는 중지하지 않는다.
- 신규 이미지 시작이 실패하면 nginx와 백엔드를 정지한 뒤 DB 백업을 복원하고, 직전 성공 이미지로 재시작한다. 첫 배포에는 직전 이미지가 없으므로 서비스가 중지된 상태로 남는다.
- SQLite의 파일과 백업은 기존 Compose 볼륨의 `/data/orchestra.db`, `/data/deploy-backups/`에 저장한다. 백업은 백엔드가 중지된 상태에서 작성한다. 실패한 신규 서버가 잠시 요청을 받았다면 DB 복원으로 그 사이의 기록은 소실될 수 있다.
- 배포 중 VM이 종료된 경우 다음 실행에서 저장된 transaction journal을 사용해 복구한다. 디스크 오류, 백업 자체 손상, 이전 이미지 삭제 등은 수동 복구가 필요하다. 실패한 커밋은 새 커밋이 올라오거나 명시적으로 재시도할 때까지 자동 재배포하지 않는다.
- 서비스가 일시 중단되는 방식이며 무중단 배포는 아니다.
- 이전 이미지와 worktree를 유지하므로 디스크를 주기적으로 확인한다. 현재 및 복구 대상 이미지/백업을 임의 삭제하지 않는다. 같은 VM의 백업만으로는 VM 회수에 대비할 수 없으므로 DB를 외부에 별도 백업한다.
- 설치 스크립트는 controller를 시스템 경로에 고정 복사한다. controller 자체를 변경한 경우 자동화 타이머가 중지되어 있고 실행 중인 배포가 없는지 확인한 뒤 최신 소스에서 설치 스크립트를 다시 실행해야 한다.

## 4. 로컬 검증

```bash
bash -n scripts/install_cicd.sh
python3 -m unittest discover -s scripts -p 'test_deploy.py' -v
python3 scripts/check_compose.py
```

마지막 명령은 Docker Compose가 실행 가능한 환경에서만 수행한다. 테스트는 별도의 임시 프로젝트와 볼륨으로 실행하므로 운영 DB에 영향을 주지 않는다. VM 전원 차단, 실제 Tunnel 및 운영 서버 배포 접근은 별도 운영 환경에서 점검한다.
