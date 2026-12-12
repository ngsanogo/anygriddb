#!/usr/bin/env bash
# The demo in one file that stands alone (docker/compose.yml and
# docker/compose.demo.yml put together), for the image given, on the
# standard output: what each release carries as anygriddb-demo.yml.
#
#   scripts/demo-file.sh anygriddb:local > demo.yml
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
file="$(
  env -i PATH="$PATH" HOME="${HOME:-/}" DOCKER_CONFIG="${DOCKER_CONFIG:-}" \
    ANYGRIDDB_DEMO_IMAGE="$1" ANYGRIDDB_DEMO_PORT="$port" \
    POSTGRES_USER=anygriddb POSTGRES_DB=anygriddb \
    POSTGRES_PASSWORD=unused AUTH_ENCRYPTION_KEY=unused \
    docker compose --env-file /dev/null --project-directory "$docker" \
    -f "$docker/compose.yml" -f "$docker/compose.demo.yml" config |
    # What the files share between their own services is in each by now.
    # Each volume takes its name from the project, whatever that one is.
    awk '/^[^ ]/ { shared = /^x-/ } !shared && !/^    name: anygriddb-demo_/'
)"
# Nothing to build, nothing of this machine, and no value given above only
# to be replaced.
if grep -nE "unused|^ +build:|$docker" <<<"$file" >&2; then
  echo "The demo's file holds what it should not." >&2
  exit 1
fi
cat <<HEAD
# AnyGridDB to try, on this machine alone: https://localhost:3000
#
#   docker compose -f anygriddb-demo.yml run --rm -T demo
#
# ANYGRIDDB_DEMO_PORT chooses another port. To remove all of it:
#
#   docker compose -p anygriddb-demo down --volumes
HEAD
# shellcheck disable=SC2016 # Compose expands it, where the demo starts
chosen='${ANYGRIDDB_DEMO_PORT:-3000}'
printf '%s\n' "${file//$port/$chosen}"
