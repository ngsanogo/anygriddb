#!/usr/bin/env bash
# `docker compose` for an install that keeps its secrets in files
# (scripts/install.sh): it reads them for Compose to fill compose.yml in,
# which still refuses to start without them, and adds compose.secrets.yml,
# which mounts the files and leaves the variables empty in the containers.
#
#   scripts/compose.sh up -d
#   scripts/compose.sh --dir /srv/anygriddb/docker up -d
#
# The stack's files are those COMPOSE_FILE names in .env, else compose.yml,
# with compose.secrets.yml last. Options before the command go to
# `docker compose`, after them. Never prints a secret.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target="$root/docker"
if [[ "${1:-}" = "--dir" ]]; then
  target="$(cd "${2:?usage: scripts/compose.sh --dir <folder> ...}" && pwd)"
  shift 2
fi
cd "$target"

# Named first, .env stays read when the options name another file too.
env_files=()
if [[ -f .env ]]; then env_files=(--env-file "$target/.env"); fi
# shellcheck source=scripts/env-file.sh
. "$root/scripts/env-file.sh"
read_env_file "$target/.env" POSTGRES_PASSWORD AUTH_ENCRYPTION_KEY \
  POSTGRES_PASSWORD_FILE AUTH_ENCRYPTION_KEY_FILE COMPOSE_FILE
# shellcheck source=scripts/secret-files.sh
. "$root/scripts/secret-files.sh"
load_secret_files "$target"

files=()
IFS=: read -r -a named <<<"${COMPOSE_FILE:-compose.yml}"
for file in "${named[@]}"; do
  if [[ "$file" != compose.secrets.yml ]]; then files+=(-f "$file"); fi
done

exec docker compose ${env_files[@]+"${env_files[@]}"} \
  ${files[@]+"${files[@]}"} -f compose.secrets.yml "$@"
