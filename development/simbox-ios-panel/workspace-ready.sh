# shellcheck shell=bash
# Sourced by qa-dot.sh and its stub test. Retry only the transient layout race.
qa_space_new() {
  local app_bin=$1 args=$2 log=$3 retries=${4:-20} delay=${5:-0.5}
  local attempt rc out err message
  : >"$log"
  for attempt in $(seq 1 "$retries"); do
    out="$log.stdout"
    err="$log.stderr"
    if "$app_bin" 'do' space.new "$args" >"$out" 2>"$err"; then
      cat "$out"
      return 0
    else
      rc=$?
    fi
    message=$(cat "$err" "$out")
    printf 'attempt=%s exit=%s\n%s\n' "$attempt" "$rc" "$message" >>"$log"
    if [[ "$message" != *"layout is unavailable"* ]]; then
      echo "space.new failed (attempt $attempt/$retries, exit $rc): $message" >&2
      return 1
    fi
    if (( attempt < retries )); then sleep "$delay"; fi
  done
  echo "space.new timed out after $retries retries: $message" >&2
  return 1
}
