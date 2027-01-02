# 서버 자동 배포

`main`에 머지하면 CI를 거쳐 캠프 VM에 자동으로 배포된다.

```
main에 push → GitHub Actions(CI) 통과
                     ↑ 1분마다 확인
VM의 systemd 타이머 → scripts/deploy.sh → docker compose build / up → 헬스체크
                                                └ 실패하면 직전 버전으로 복구
```

VM은 VPN 안에 있어 GitHub에서 SSH로 접속할 수 없다. 그래서 VM이 먼저 GitHub를 확인한다. 저장소가 공개라 외부 PR의 코드가 VM에서 실행될 수 있는 self-hosted runner는 쓰지 않는다. GitHub에 등록할 Secret은 없다.

## 처음 한 번만 (VM에서)

Docker, Compose v2, git, curl, python3가 필요하다. `main`에 이 파일이 들어간 뒤 진행한다.

```sh
git clone https://github.com/madcamp-official/26w-w1-c3-05.git
cd 26w-w1-c3-05
bash scripts/install_deploy.sh
journalctl -u madchestra-deploy -f
```

- 이미 VM에서 `docker compose`로 실행 중이면 새로 클론하지 말고 **그 폴더에서** 설치한다. DB 볼륨은 폴더 이름으로 구분되므로 다른 폴더에서 실행하면 빈 DB로 시작한다.
- 8080이 사용 중이면 저장소 루트의 `.env`에 `ORCHESTRA_PORT=8081`을 적는다.
- Cloudflare Tunnel은 이 스크립트가 건드리지 않는다. 터널의 대상이 `http://localhost:8080`(또는 바꾼 포트)인지 확인한다.

## 평소 사용

| 하고 싶은 일 | 방법 |
|---|---|
| 배포 | `dev` → `main` PR을 머지 |
| 배포 취소 | `main`에서 해당 커밋을 revert. 마이그레이션이 포함됐다면 아래 DB 항목 참고 |
| 로그 보기 | `journalctl -u madchestra-deploy -n 100` |
| 현재 배포된 커밋 | `cat .deploy/current` |
| 실패한 커밋 다시 시도 | `bash scripts/deploy.sh --retry` |
| 자동 배포 멈추기 / 다시 켜기 | `sudo systemctl stop madchestra-deploy.timer` / `start` |

배포용 폴더의 파일은 직접 고치지 않는다.

## 실패했을 때

- **CI 실패:** 배포하지 않는다.
- **빌드 실패:** 기존 서비스를 그대로 두고 최대 3번 시도한다.
- **실행 후 헬스체크 실패:** 직전 버전으로 되돌린다. 같은 커밋은 다시 시도하지 않는다. 첫 배포는 되돌릴 버전이 없다.

## DB

배포 직전에 SQLite를 볼륨의 `/data/backups`에 복사하고 최근 10개를 남긴다. 실패한 버전이 마이그레이션을 적용했다면 이 백업으로 복원하므로, 그 사이(보통 몇 분 이내)에 저장된 기록은 사라진다.

정상 배포된 마이그레이션을 나중에 revert하면 이전 코드가 DB 버전을 몰라 시작하지 못한다. 이때는 되돌리는 대신 새 마이그레이션을 추가한다.

같은 VM 안의 백업이라 VM이 회수되면 함께 사라진다. 캠프가 끝나기 전에 밖으로 복사한다.

```sh
docker compose cp backend:/data/backups ./orchestra-backups
```
