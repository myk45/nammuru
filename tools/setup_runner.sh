#!/bin/bash
# Makes this computer the photo checker: a GitHub runner for the PRIVATE nammuru-reports repo, as its own user without access to your files.
# Run it in your own terminal (it asks for your password):  bash tools/setup_runner.sh        To take it away again:  bash tools/setup_runner.sh remove
set -euo pipefail
REPO=myk45/nammuru-reports WHO=nammuru-runner DIR=/opt/nammuru-runner
[ "$(gh repo view $REPO --json visibility --jq .visibility)" = PRIVATE ] || { echo "Stopped: $REPO is not private. A runner on a public repo lets strangers run code here."; exit 1; }
as() { sudo -u $WHO env HOME=$DIR bash -c 'cd "$HOME" && "$@"' _ "$@"; }

if [ "${1:-}" = remove ]; then
  gh workflow disable check.yml -R $REPO || true
  sudo bash -c "cd $DIR && ./svc.sh stop; ./svc.sh uninstall" || true
  as ./config.sh remove --token "$(gh api -X POST repos/$REPO/actions/runners/remove-token --jq .token)"
  sudo userdel $WHO && sudo rm -rf $DIR
  echo "Removed."; exit
fi

curl -fsS http://127.0.0.1:11434/api/tags | grep -q "qwen3.5:9b" || { echo "Stopped: Ollama is not running, or the model is missing (ollama pull qwen3.5:9b)."; exit 1; }
read -r NAME SUM < <(gh api repos/actions/runner/releases/latest --jq '.assets[] | select(.name | test("^actions-runner-linux-x64-[0-9.]+\\.tar\\.gz$")) | .name + " " + (.digest | ltrimstr("sha256:"))')
TAG=$(gh api repos/actions/runner/releases/latest --jq .tag_name) TMP=$(mktemp -d)
curl -fL --progress-bar -o "$TMP/runner.tar.gz" "https://github.com/actions/runner/releases/download/$TAG/$NAME"
echo "$SUM  $TMP/runner.tar.gz" | sha256sum -c -

id $WHO >/dev/null 2>&1 || sudo useradd --system --home-dir $DIR --shell /usr/sbin/nologin $WHO
sudo mkdir -p $DIR && sudo tar xzf "$TMP/runner.tar.gz" -C $DIR && sudo chown -R $WHO: $DIR && sudo chmod 700 $DIR && rm -r "$TMP"
sudo test -e $DIR/.runner || as ./config.sh --unattended --replace --url https://github.com/$REPO --name laptop --labels photos --token "$(gh api -X POST repos/$REPO/actions/runners/registration-token --jq .token)"
sudo bash -c "cd $DIR && ([ -f .service ] || ./svc.sh install $WHO)"
# Lowest priority, a memory limit, and no way to become another user, so it never gets in the way of your own work.
UNIT=$(sudo cat $DIR/.service)
sudo mkdir -p "/etc/systemd/system/$UNIT.d"
printf '[Service]\nNice=15\nMemoryMax=1G\nNoNewPrivileges=yes\nProtectHome=yes\nPrivateTmp=yes\nProtectSystem=full\n' | sudo tee "/etc/systemd/system/$UNIT.d/limits.conf" >/dev/null
sudo systemctl daemon-reload && sudo systemctl enable --now "$UNIT" && sudo systemctl restart "$UNIT"
gh workflow enable check.yml -R $REPO
gh workflow run check.yml -R $REPO
echo; echo "Done. This computer now checks new photos while it is on. See the runs at https://github.com/$REPO/actions"
