#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=development/simbox-ios-panel/workspace-ready.sh
source "$(dirname -- "$0")/workspace-ready.sh"

tmp=$(mktemp -d /tmp/herdr-space-ready-test.XXXXXXXX)
trap 'rm -rf "$tmp"' EXIT
stub="$tmp/app"

cat >"$stub" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
[[ "$1 $2" == "do space.new" ]]
count_file="$QA_STUB_DIR/count"
count=0
[[ ! -f "$count_file" ]] || count=$(<"$count_file")
count=$((count + 1))
printf '%s\n' "$count" >"$count_file"
case "$QA_STUB_MODE:$count" in
  retry:1) echo 'herdr-app: layout is unavailable' >&2; exit 2 ;;
  retry:*) printf '{"space":"sp-fixture","terminal":"local/t-fixture"}\n' ;;
  fatal:*) echo 'herdr-app: core fixture rejected request' >&2; exit 7 ;;
esac
SH
chmod +x "$stub"

export QA_STUB_DIR="$tmp" QA_STUB_MODE=retry
args='{"name":"fixture","focus":true,"argv":["/usr/bin/sleep","100"]}'
result=$(qa_space_new "$stub" "$args" "$tmp/retry.log" 3 0)
[[ "$result" == '{"space":"sp-fixture","terminal":"local/t-fixture"}' ]]
[[ "$(<"$tmp/count")" == 2 ]]
grep -q 'layout is unavailable' "$tmp/retry.log"

rm -f "$tmp/count"
export QA_STUB_MODE=fatal
if qa_space_new "$stub" "$args" "$tmp/fatal.log" 3 0 2>"$tmp/fatal.stderr"; then
  echo 'esperava falha definitiva' >&2; exit 1
fi
[[ "$(<"$tmp/count")" == 1 ]]
grep -q 'core fixture rejected request' "$tmp/fatal.log"
grep -q 'core fixture rejected request' "$tmp/fatal.stderr"
echo 'workspace readiness: sucesso com retry + falha real sem retry'
