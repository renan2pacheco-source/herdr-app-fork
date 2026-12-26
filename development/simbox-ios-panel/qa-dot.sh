#!/usr/bin/env bash
set -euo pipefail
umask 077

script_dir=$(cd -- "$(dirname -- "$0")" && pwd -P)
# shellcheck source=development/simbox-ios-panel/workspace-ready.sh
source "$script_dir/workspace-ready.sh"
repo=$(cd -- "$script_dir/../.." && pwd -P)
command_name=${1:-}
root=${2:-}
startup_incomplete=0

fail() { echo "qa-dot: $*" >&2; exit 1; }

valid_root() {
  [[ -n "$root" && ! -L "$root" && -d "$root" ]] || fail "raiz de QA ausente ou symlink"
  root=$(cd -- "$root" && pwd -P)
  [[ "$root" == /tmp/herdr-ios-preview.* ]] || fail "raiz fora do prefixo temporário esperado"
  [[ "$(stat -c %u "$root")" == "$(id -u)" ]] || fail "raiz pertence a outro UID"
  [[ -f "$root/state/token" ]] || fail "manifesto de identidade ausente"
}

token=
load_env() {
  valid_root
  token=$(<"$root/state/token")
  [[ "$token" =~ ^herdr-ios-preview-[A-Za-z0-9._-]+$ ]] || fail "token inválido"
  export HOME="$root/home" HERDR_APP_HOME="$root/app"
  export XDG_RUNTIME_DIR="$root/runtime" XDG_STATE_HOME="$root/state/xdg-state"
  export XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache" XDG_DATA_HOME="$root/data"
  export TMPDIR="$root/tmp" HC_SESSION="$token" HC_SOCKET="$root/runtime/herdr-core.sock"
  HERDR_CORE_DIRS="$(dirname -- "$(<"$root/state/hc-bin")")"
  export HERDR_APP_NO_SOUND=1 XDG_SESSION_TYPE=wayland GDK_BACKEND=wayland
  WAYLAND_DISPLAY="$(<"$root/state/wayland-display")"
  export HERDR_QA_TOKEN="$token"
  PATH="$(dirname -- "$(<"$root/state/hc-bin")"):$(dirname -- "$(<"$root/state/app-bin")"):/usr/bin:/bin"
  export HERDR_CORE_DIRS WAYLAND_DISPLAY PATH
}

proc_is_owned() {
  local role=$1 pid exe env_text pgid sid
  [[ -f "$root/state/$role.pid" && -f "$root/state/$role.exe" ]] || return 1
  pid=$(<"$root/state/$role.pid")
  [[ "$pid" =~ ^[0-9]+$ && -r "/proc/$pid/environ" ]] || return 1
  exe=$(readlink -f "/proc/$pid/exe" 2>/dev/null || true)
  [[ "$exe" == "$(<"$root/state/$role.exe")" ]] || return 1
  env_text=$(tr '\0' '\n' <"/proc/$pid/environ")
  grep -Fxq "HERDR_QA_TOKEN=$token" <<<"$env_text" || return 1
  grep -Fxq "HERDR_QA_ROLE=$role" <<<"$env_text" || return 1
  read -r pgid sid < <(ps -o pgid= -o sid= -p "$pid")
  [[ "$pgid" == "$pid" && "$sid" == "$pid" ]]
}

group_is_owned() {
  local role=$1 leader=$2 pid pgid sid env_text found=0
  while read -r pid pgid sid; do
    [[ "$pgid" == "$leader" ]] || continue
    found=1
    [[ "$sid" == "$leader" && -r "/proc/$pid/environ" ]] || return 1
    env_text=$(tr '\0' '\n' <"/proc/$pid/environ")
    grep -Fxq "HERDR_QA_TOKEN=$token" <<<"$env_text" || return 1
    grep -Fxq "HERDR_QA_ROLE=$role" <<<"$env_text" || return 1
  done < <(ps -eo pid=,pgid=,sid=)
  [[ "$found" == 1 ]]
}

socket_owned_by() {
  local role=$1 path=$2 pid inode fd
  proc_is_owned "$role" || return 1
  pid=$(<"$root/state/$role.pid")
  [[ -S "$path" ]] || return 1
  inode=$(awk -v path="$path" '$8 == path { print $7; exit }' /proc/net/unix)
  [[ -n "$inode" ]] || return 1
  for fd in /proc/"$pid"/fd/*; do
    [[ "$(readlink "$fd" 2>/dev/null || true)" == "socket:[$inode]" ]] && return 0
  done
  return 1
}

wait_socket() {
  local role=$1 path=$2
  for _ in $(seq 1 150); do
    proc_is_owned "$role" || fail "$role saiu antes de publicar seu socket"
    socket_owned_by "$role" "$path" && return 0
    sleep 0.1
  done
  fail "$role não publicou socket próprio em $path"
}

launch_role() {
  local role=$1 executable=$2 log=$3
  shift 3
  local exe
  exe=$(readlink -f "$executable")
  printf '%s\n' "$exe" >"$root/state/$role.exe"
  setsid env -i \
    "PATH=$PATH" "HOME=$HOME" "TMPDIR=$TMPDIR" \
    "XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR" "XDG_STATE_HOME=$XDG_STATE_HOME" \
    "XDG_CONFIG_HOME=$XDG_CONFIG_HOME" "XDG_CACHE_HOME=$XDG_CACHE_HOME" \
    "XDG_DATA_HOME=$XDG_DATA_HOME" "HERDR_APP_HOME=$HERDR_APP_HOME" \
    "HC_SESSION=$HC_SESSION" "HC_SOCKET=$HC_SOCKET" "HERDR_CORE_DIRS=$HERDR_CORE_DIRS" \
    "HERDR_APP_NO_SOUND=1" "XDG_SESSION_TYPE=wayland" "GDK_BACKEND=wayland" \
    "WAYLAND_DISPLAY=$WAYLAND_DISPLAY" "HERDR_QA_TOKEN=$token" "HERDR_QA_ROLE=$role" \
    "$exe" "$@" >"$log" 2>&1 </dev/null &
  echo $! >"$root/state/$role.pid"
  for _ in $(seq 1 30); do
    proc_is_owned "$role" && return 0
    sleep 0.1
  done
  fail "$role PID não passou verificação de executável/token/sessão; veja $log"
}

stop_role() {
  local role=$1 pid
  [[ -f "$root/state/$role.pid" ]] || return 0
  if ! proc_is_owned "$role"; then
    echo "qa-dot: preservado $role: PID não corresponde a executável/token/sessão próprios" >&2
    return 1
  fi
  pid=$(<"$root/state/$role.pid")
  group_is_owned "$role" "$pid" || fail "grupo $role tem membro sem token/sessão próprios; sem sinalizar"
  kill -TERM -- "-$pid"
  for _ in $(seq 1 50); do
    kill -0 -- "-$pid" 2>/dev/null || return 0
    sleep 0.1
  done
  kill -0 -- "-$pid" 2>/dev/null || return 0
  group_is_owned "$role" "$pid" || fail "grupo $role mudou de identidade; sem SIGKILL"
  kill -KILL -- "-$pid"
  for _ in $(seq 1 20); do
    kill -0 -- "-$pid" 2>/dev/null || return 0
    sleep 0.1
  done
  echo "qa-dot: $role continua vivo; sem remover arquivos de estado" >&2
  return 1
}

stop_all() {
  local failed=0
  close_workspace || return 1
  stop_role app || failed=1
  stop_role core || failed=1
  stop_role weston || failed=1
  return "$failed"
}

close_workspace() {
  local app_bin space terminal reply state
  [[ -f "$root/state/space-id" ]] || return 0
  if ! proc_is_owned app || ! socket_owned_by app "$HERDR_APP_HOME/herdr-app.sock"; then
    fail "app indisponível; preservando core e terminal do workspace QA"
  fi
  app_bin=$(<"$root/state/app-bin")
  space=$(<"$root/state/space-id")
  terminal=$(<"$root/state/terminal-id")
  reply=$(python3 -c 'import json,sys; print(json.dumps({"id":sys.argv[1],"confirmed":True}))' "$space")
  "$app_bin" 'do' space.close "$reply" >/dev/null || fail "não fechou o workspace temporário $space"
  for _ in $(seq 1 100); do
    state=$("$(<"$root/state/hc-bin")" get "$terminal" 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("state", ""))' 2>/dev/null || true)
    [[ "$state" == finished ]] && { rm -f "$root/state/space-id" "$root/state/terminal-id"; return 0; }
    sleep 0.1
  done
  fail "terminal fixture $terminal não confirmou estado finished; core preservado"
}

check_core_pid() {
  local expected status
  expected=$(<"$root/state/core.pid")
  status=$("$(<"$root/state/hc-bin")" server status --json) || fail "core privado não responde"
  python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("pid") == int(sys.argv[1]) else 1)' "$expected" <<<"$status" \
    || fail "hc server status aponta para outro PID"
}

start() {
  local hc_bin app_bin weston_bin display_name
  [[ -z "$root" ]] || fail "start não recebe raiz; launcher cria uma com mktemp"
  root=$(mktemp -d /tmp/herdr-ios-preview.XXXXXXXX)
  chmod 700 "$root"
  mkdir -m 700 "$root"/{home,app,runtime,state,config,cache,data,tmp}
  mkdir -m 700 "$root/state/xdg-state"
  token="herdr-ios-preview-${root##*.}"
  printf '%s\n' "$token" >"$root/state/token"
  startup_incomplete=1

  hc_bin=$(command -v hc) || fail "hc não encontrado; nenhum processo foi iniciado"
  app_bin=${HERDR_APP_BIN:-$repo/target/debug/herdr-app}
  weston_bin=$(command -v weston) || fail "weston não encontrado; nenhum processo foi iniciado"
  [[ -x "$app_bin" ]] || fail "Herdr debug não executável: $app_bin; use HERDR_APP_BIN"
  hc_bin=$(readlink -f "$hc_bin")
  app_bin=$(readlink -f "$app_bin")
  weston_bin=$(readlink -f "$weston_bin")
  printf '%s\n' "$hc_bin" >"$root/state/hc-bin"
  printf '%s\n' "$app_bin" >"$root/state/app-bin"
  display_name="herdr-preview-${root##*.}"
  printf '%s\n' "$display_name" >"$root/state/wayland-display"
  load_env

  mkdir -p "$HERDR_APP_HOME/mods/herdr-ios-sim"
  chmod 700 "$HERDR_APP_HOME/mods/herdr-ios-sim"
  cp "$script_dir/main.js" "$script_dir/mod.json" "$script_dir/preview-fixture.mjs" "$HERDR_APP_HOME/mods/herdr-ios-sim/"
  printf '{"fixture":"green"}\n' >"$HERDR_APP_HOME/herdr-ios-sim.json"
  # This disposable app home records the same skip outcome the official Welcome writes.
  printf '{"frame.welcomed":"skipped"}\n' >"$HERDR_APP_HOME/shared.json"
  [[ ! -e "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" && ! -e "$HC_SOCKET" ]] || fail "socket de destino já existe"

  launch_role weston "$weston_bin" "$root/weston.log" \
    --backend=headless --renderer=gl --fake-seat --no-config --idle-time=0 \
    --socket="$WAYLAND_DISPLAY" --width=1400 --height=900
  wait_socket weston "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"

  launch_role core "$hc_bin" "$root/core.log" serve
  wait_socket core "$HC_SOCKET"
  check_core_pid

  launch_role app "$app_bin" "$root/app.log"
  wait_socket app "$HERDR_APP_HOME/herdr-app.sock"
  check_core_pid
  local space_args space_result space_id terminal_id tab_args tab_result
  space_args=$(python3 -c 'import json,sys; print(json.dumps({"name":"iOS preview fixture","folder":sys.argv[1],"argv":["/usr/bin/sleep","100"],"focus":True}))' "$root/home")
  if ! space_result=$(qa_space_new "$app_bin" "$space_args" "$root/workspace.log" 20 0.5); then
    fail "space.new falhou; $(tail -n 1 "$root/workspace.log"); log=$root/workspace.log"
  fi
  space_id=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["space"])' <<<"$space_result")
  terminal_id=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["terminal"])' <<<"$space_result")
  [[ -n "$space_id" && -n "$terminal_id" ]] || fail "space.new não retornou IDs"
  printf '%s\n' "$space_id" >"$root/state/space-id"
  printf '%s\n' "$terminal_id" >"$root/state/terminal-id"
  tab_args=$(python3 -c 'import json,sys; print(json.dumps({"space":sys.argv[1],"name":"green fixture","mod":"herdr-ios-sim","focus":True}))' "$space_id")
  tab_result=$("$app_bin" 'do' tab.new "$tab_args") || fail "não abriu o mod fixture no workspace isolado"
  python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get("space")==sys.argv[1] and d.get("pane") else 1)' "$space_id" <<<"$tab_result" \
    || fail "tab.new não confirmou pane fixture no workspace esperado"
  sleep 1
  startup_incomplete=0
  echo "QA_ROOT=$root"
  echo "core pid=$(<"$root/state/core.pid"), socket=$HC_SOCKET" >&2
  echo "weston pid=$(<"$root/state/weston.pid"), socket=$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" >&2
  echo "app pid=$(<"$root/state/app.pid"), socket=$HERDR_APP_HOME/herdr-app.sock" >&2
}

on_exit() {
  local rc=$?
  if (( startup_incomplete )); then stop_all || true; fi
  exit "$rc"
}

case "$command_name" in
  start)
    trap on_exit EXIT
    start
    ;;
  status|shot|stop)
    load_env
    if [[ "$command_name" == stop ]]; then
      stop_all
      exit $?
    fi
    if ! proc_is_owned weston || ! socket_owned_by weston "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"; then fail "Weston/socket privado não conferem"; fi
    if ! proc_is_owned core || ! socket_owned_by core "$HC_SOCKET"; then fail "core/socket privado não conferem"; fi
    if ! proc_is_owned app || ! socket_owned_by app "$HERDR_APP_HOME/herdr-app.sock"; then fail "app/socket privado não conferem"; fi
    check_core_pid
    if [[ "$command_name" == shot ]]; then
      app_bin=$(<"$root/state/app-bin")
      output="$root/preview-$(date +%s%N).png"
      [[ ! -e "$output" ]] || fail "captura já existe; preservando $output"
      shot_path=$(timeout --signal=TERM 15 "$app_bin" shot "$output") || fail "herdr-app shot falhou; sem fallback para captura de compositor"
      [[ "$shot_path" == "$output" && -s "$output" ]] || fail "herdr-app shot não confirmou arquivo PNG"
      python3 "$script_dir/preview-png-guard.py" "$output" || fail "captura sem área verde íntegra; sem fallback"
      if ! proc_is_owned app || ! socket_owned_by app "$HERDR_APP_HOME/herdr-app.sock"; then fail "identidade do app mudou após shot"; fi
      check_core_pid
      echo "$output"
    else
      echo "PIDs próprios conferidos: weston $(<"$root/state/weston.pid"), core $(<"$root/state/core.pid"), app $(<"$root/state/app.pid")"
      echo "Sockets Unix privados conferidos; fixture verde offline."
    fi
    ;;
  *)
    echo "uso: $0 start | status RAIZ | shot RAIZ | stop RAIZ" >&2
    exit 2
    ;;
esac
