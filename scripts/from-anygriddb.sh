#!/usr/bin/env bash
# Prepares an install made before 0.32.0, when TableurDB was named
# AnyGridDB, to start as this version. Run once, before the first start:
#
#   scripts/from-anygriddb.sh                 # docker/ beside this script
#   scripts/from-anygriddb.sh /srv/grid       # the folder of .env
#
# It changes .env alone, and there two things:
#
#   - COMPOSE_PROJECT_NAME=anygriddb, unless the file names a project
#     already. Compose names a stack's volumes after its project: under the
#     new name it would start beside the data, on empty volumes. No volume
#     is renamed, copied or read.
#   - The settings renamed with the product: ANYGRIDDB_TRUSTED_PROXIES
#     becomes TABLEURDB_TRUSTED_PROXIES, and so on, with their values.
#
# Everything else stays as it is, and the file before is kept beside it as
# .env.before-tableurdb. Run again, it changes nothing. A stack started
# with `-p <name>` goes on with that option, which wins over the file.
# Never prints a value.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
target="$(cd "${1:-$root/docker}" && pwd)"
env_file="$target/.env"
kept="$target/.env.before-tableurdb"

if [[ ! -f "$env_file" ]]; then
  echo "from-anygriddb.sh: no .env in $target: nothing was changed." >&2
  echo "Move the folder of the install first (docs/operations.md, From AnyGridDB)." >&2
  exit 1
fi

umask 077
part="$(mktemp "$target/.env.XXXXXX")"
trap 'rm -f "$part"' EXIT

settings="ACCEPT_UPGRADE PROXY_ALLOW_PLAINTEXT SOURCES_ALLOWED_HOSTS SOURCES_ALLOW_PLAINTEXT TRUSTED_PROXIES"
cat "$env_file" >"$part.next"
trap 'rm -f "$part" "$part.next"' EXIT
renamed=()
both=()
for setting in $settings; do
  if ! grep -Eq "^[[:space:]]*(export[[:space:]]+)?ANYGRIDDB_${setting}[[:space:]]*=" "$part.next"; then
    # Left commented, it is an example: it follows the name, unsaid.
    :
  elif grep -Eq "^[[:space:]]*(export[[:space:]]+)?TABLEURDB_${setting}[[:space:]]*=" "$part.next"; then
    # Which of the two is right is the operator's to say.
    both+=("$setting")
    continue
  else
    renamed+=("$setting")
  fi
  sed -E "s/^([[:space:]]*(#[[:space:]]*)?(export[[:space:]]+)?)ANYGRIDDB_(${setting}[[:space:]]*=)/\1TABLEURDB_\4/" \
    "$part.next" >"$part"
  cat "$part" >"$part.next"
done
cat "$part.next" >"$part"

named=""
if ! grep -Eq '^[[:space:]]*(export[[:space:]]+)?COMPOSE_PROJECT_NAME[[:space:]]*=[[:space:]]*[^[:space:]#]' "$part"; then
  named=yes
  # A last line without its end would run into the one added.
  if [[ -n "$(tail -c 1 "$part")" ]]; then echo >>"$part"; fi
  {
    echo "# The stack's name before 0.32.0, which its volumes bear: without this"
    echo "# line it would start beside its data, on empty ones."
    echo "COMPOSE_PROJECT_NAME=anygriddb"
  } >>"$part"
fi

if cmp -s "$part" "$env_file"; then
  echo "$env_file is ready: nothing was changed."
else
  if [[ ! -e "$kept" ]]; then cat "$env_file" >"$kept"; fi
  chmod 600 "$part" "$kept"
  mv "$part" "$env_file"
  if [[ -n "$named" ]]; then
    echo "COMPOSE_PROJECT_NAME=anygriddb added: the stack goes on with its volumes."
  fi
  for setting in ${renamed[@]+"${renamed[@]}"}; do
    echo "ANYGRIDDB_$setting is now TABLEURDB_$setting."
  done
  echo "The file before is kept as $kept."
fi
for setting in ${both[@]+"${both[@]}"}; do
  echo "Both ANYGRIDDB_$setting and TABLEURDB_$setting are set: the second is read. Remove the first." >&2
done
