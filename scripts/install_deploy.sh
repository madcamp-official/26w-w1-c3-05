#!/usr/bin/env bash
# VM에서 한 번만 실행한다. 1분마다 scripts/deploy.sh를 돌리는 systemd 타이머를 등록한다.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_USER="$(id -un)"
cd "$ROOT"

fail() { echo "설치 중단: $*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || fail "sudo 없이 일반 계정으로 실행할 것 (필요한 곳에서만 sudo를 묻는다)"
for tool in git curl python3 flock docker systemctl; do
  command -v "$tool" >/dev/null || fail "$tool 이(가) 없음"
done
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2가 필요함"
docker info >/dev/null 2>&1 || fail "$RUN_USER 계정으로 docker를 쓸 수 없음 (sudo usermod -aG docker $RUN_USER 후 재로그인)"
[ -z "$(git status --porcelain --untracked-files=no)" ] || fail "커밋하지 않은 변경이 있음. 배포용 클론에서는 파일을 직접 고치지 않는다"

sudo tee /etc/systemd/system/madchestra-deploy.service >/dev/null <<UNIT
[Unit]
Description=Deploy MADchestra when main passes CI
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=oneshot
User=$RUN_USER
WorkingDirectory=$ROOT
ExecStart=/bin/bash "$ROOT/scripts/deploy.sh"
TimeoutStartSec=30min
UNIT

sudo tee /etc/systemd/system/madchestra-deploy.timer >/dev/null <<'UNIT'
[Unit]
Description=Check main for a new MADchestra release every minute

[Timer]
OnActiveSec=5s
OnBootSec=1min
OnUnitInactiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable docker.service
sudo systemctl enable madchestra-deploy.timer
sudo systemctl restart madchestra-deploy.timer
echo "설치 완료. 로그: journalctl -u madchestra-deploy -f"
