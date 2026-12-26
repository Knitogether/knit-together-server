#!/usr/bin/env bash
# Install outside the checkout as a forced command for the Actions key.
set -Eeuo pipefail
umask 077
export PATH=/usr/local/bin:/usr/bin:/bin
export GIT_TERMINAL_PROMPT=0
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]] || exit 64
sha=${BASH_REMATCH[1]}
repo=https://github.com/Knitogether/knit-together-server.git
branch=261018-new
base="$HOME/knit-deploy"
live="$HOME/knit-server"
exec 9>"$base/deploy.lock"
flock -n 9 || exit 75
[[ -L $live && -s $base/.env ]]
previous=$(readlink -f "$live")
[[ -f "$previous/config/ecosystem.config.js" ]]
check_head() {
  local head
  head=$(git ls-remote --exit-code "$repo" "refs/heads/$branch" | cut -f1)
  [[ $head == "$sha" ]] || { echo 'Stale release'; return 1; }
}
check_head
stage=$(mktemp -d "$base/releases/$sha.XXXXXX")
probe=
switched=0
link_release() {
  ln -s "$1" "$stage.link"
  mv -Tf "$stage.link" "$live"
}
start_release() {
  (cd -P "$1"
   pm2 delete knit-server >/dev/null 2>&1 || true
   pm2 start ./config/ecosystem.config.js --only knit-server >/dev/null)
}
healthy() {
  local body
  for _ in {1..30}; do
    if body=$(curl --max-time 2 -fs "http://127.0.0.1:$1/health") &&
       [[ $body == *'"status":"ok"'* && $body == *"$2"* ]]; then return 0; fi
    sleep 1
  done
  return 1
}
finish() {
  local status=$?
  trap - EXIT HUP INT TERM
  if [[ -n $probe ]]; then kill "$probe" 2>/dev/null || true; fi
  if ((status != 0 && switched)); then
    echo 'Restoring previous release'
    link_release "$previous"
    start_release "$previous"
    healthy 8000 '' && pm2 save >/dev/null || echo 'Rollback health check failed' >&2
  fi
  exit "$status"
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

git clone --quiet --depth 1 --single-branch --branch "$branch" "$repo" "$stage"
cd "$stage"
[[ $(git rev-parse HEAD) == "$sha" ]]
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
cp "$base/.env" .env
printf '\nRELEASE_SHA=%s\n' "$sha" >> .env
PORT=18080 HOST_BIND=127.0.0.1 node src/server.js 9>&- >"$base/probe.log" 2>&1 &
probe=$!
healthy 18080 "$sha"
kill "$probe"
wait "$probe" || true
probe=
check_head
switched=1
link_release "$stage"
start_release "$stage"
healthy 8000 "$sha"
curl -fsS --max-time 10 https://api.knittogether.online/health | grep -Fq "$sha"
curl -fsS --max-time 10 https://api.knittogether.online/api/room/list |
  node -e 'if (!Array.isArray(JSON.parse(require("fs").readFileSync(0)).roomInfo)) process.exit(1)'
pm2 save >/dev/null
switched=0
echo "Deployed $sha"
