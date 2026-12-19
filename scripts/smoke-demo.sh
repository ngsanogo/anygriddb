#!/usr/bin/env bash
# Tries the demo of an image as someone new to AnyGridDB does: the one file
# a release carries (scripts/demo-file.sh), the one command, then the
# sign-in it says. A throwaway project, removed afterwards whatever happened.
#
#   scripts/smoke-demo.sh                           # the image anygriddb:local
#   SMOKE_IMAGE=anygriddb:x scripts/smoke-demo.sh   # another image
#   SMOKE_PORT=3444 scripts/smoke-demo.sh           # another port
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ANYGRIDDB_DEMO_PORT="${SMOKE_PORT:-3444}"
address="https://localhost:$ANYGRIDDB_DEMO_PORT"
project="${SMOKE_PROJECT:-anygriddb-demo-smoke-$$}"
work="$(mktemp -d)"
compose=(docker compose -p "$project" -f -)

cleanup() {
  status=$?
  if [[ "$status" -ne 0 ]]; then
    echo "The demo did not start as it should: what it said." >&2
    "${compose[@]}" logs --no-color --tail 80 <"$work/demo.yml" >&2 || true
  fi
  docker compose -p "$project" down --volumes >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT

fail() {
  echo "$1" >&2
  exit 1
}

"$root/scripts/demo-file.sh" "${SMOKE_IMAGE:-anygriddb:local}" >"$work/demo.yml"

# From nothing, the file on the standard input as a download gives it.
start() {
  "${compose[@]}" run --rm -T demo <"$work/demo.yml"
}
said="$(start)"
echo "$said"
grep -Fq "AnyGridDB is ready: $address" <<<"$said" ||
  fail "The demo did not say where it answers."
password="$(sed -n 's/^ *password: //p' <<<"$said")"
[[ "$password" =~ ^[0-9a-f]{20}$ ]] || fail "The demo gave no password."

# This machine alone reaches it.
bound="$(docker compose -p "$project" ps --format '{{.Ports}}' app)"
[[ "$bound" == "127.0.0.1:$ANYGRIDDB_DEMO_PORT->4000/tcp" ]] ||
  fail "The demo answers elsewhere than on the loopback: $bound"

# Each of its people signs in, with no second factor to set up, and
# finds the sample bases.
ask() {
  curl --fail --silent --show-error --insecure --cookie "$work/cookies" \
    --cookie-jar "$work/cookies" "$address/trpc/$1" "${@:2}"
}
for person in demo reader editor commenter contributor approver validator; do
  rm -f "$work/cookies"
  answer="$(ask auth.login --header "content-type: application/json" \
    --data "{\"email\":\"$person@example.org\",\"password\":\"$password\"}")"
  [[ "$answer" == *'"status":"session"'* ]] ||
    fail "$person@example.org could not sign in: $answer"
  answer="$(ask catalog.list)"
  [[ "$answer" == *'"name":"Water quality"'* ]] ||
    fail "$person@example.org does not find the sample base."
  [[ "$answer" == *'"name":"Clinic observations"'* ]] ||
    fail "$person@example.org does not find the clinic observations."
  [[ "$answer" == *'"name":"CRM"'* ]] ||
    fail "$person@example.org does not find the CRM base."
  [[ "$answer" == *'"name":"Every field"'* ]] ||
    fail "$person@example.org does not find the every-field base."
done

# Started again, it is the same demo.
[[ "$(start 2>/dev/null)" == "$said" ]] ||
  fail "Started again, the demo says something else."

# Taken away with the command it gives, nothing of it is left.
docker compose -p "$project" down --volumes >/dev/null 2>&1
left="$(docker volume ls --quiet --filter "label=com.docker.compose.project=$project")"
[[ -z "$left" ]] || fail "The demo left volumes behind: $left"

echo "The demo started, said how to sign in, and left nothing behind."
