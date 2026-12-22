#!/usr/bin/env bash
# The demo in one file that stands alone (docker/compose.yml and
# docker/compose.demo.yml put together), for the image given, on the
# standard output: what each release carries as tableurdb-demo.yml.
#
#   scripts/demo-file.sh tableurdb:local > demo.yml
#   docker compose -f demo.yml run --rm -T demo
set -euo pipefail

if [[ $# -ne 1 || -z "$1" ]]; then
  echo "usage: scripts/demo-file.sh <image>" >&2
  exit 2
fi
docker="$(cd "$(dirname "${BASH_SOURCE[0]}")/../docker" && pwd)"
# Compose answers every variable as it puts the files together. The port
# alone is left to whoever starts the demo: a number nothing else here
# holds takes its place, then gives it back.
port=64999
former=64998
file="$(
  env -i PATH="$PATH" HOME="${HOME:-/}" DOCKER_CONFIG="${DOCKER_CONFIG:-}" \
    TABLEURDB_DEMO_IMAGE="$1" TABLEURDB_DEMO_PORT="$port" \
    ANYGRIDDB_DEMO_PORT="$former" \
    POSTGRES_USER=tableurdb POSTGRES_DB=tableurdb \
    POSTGRES_PASSWORD=unused AUTH_ENCRYPTION_KEY=unused \
    docker compose --env-file /dev/null --project-directory "$docker" \
    -f "$docker/compose.yml" -f "$docker/compose.demo.yml" config |
    # What the files share between their own services is in each by now.
    # Each volume takes its name from the project, whatever that one is.
    awk '/^[^ ]/ { shared = /^x-/ } !shared && !/^    name: tableurdb-demo_/'
)"
# Nothing to build, nothing of this machine, and no value given above only
# to be replaced.
if grep -nE "unused|^ +build:|$docker" <<<"$file" >&2; then
  echo "The demo's file holds what it should not." >&2
  exit 1
fi
cat <<HEAD
# TableurDB to try, on this machine alone: https://localhost:3000
#
#   docker compose -f tableurdb-demo.yml run --rm -T demo
#
# TABLEURDB_DEMO_PORT chooses another port. To remove all of it:
#
#   docker compose -p tableurdb-demo down --volumes
HEAD
# shellcheck disable=SC2016 # Compose expands it, where the demo starts
# Its former name too, in 0.32 (ADR 0222).
chosen='${TABLEURDB_DEMO_PORT:-${ANYGRIDDB_DEMO_PORT:-3000}}'
file="${file//$port/$chosen}"
# shellcheck disable=SC2016
chosen='${ANYGRIDDB_DEMO_PORT:-}'
printf '%s\n' "${file//$former/$chosen}"
