#!/usr/bin/env bash
# Load on the stack scripts/verify/stack.sh started, for a fixed time,
# with scripts/vps/load.mjs: clients that ask /health, write a row and
# read a page of rows through the public API, over and over. The API's
# limit is raised to its top first, as an operator does for many people
# behind one address, so that the load is the instance's and not the
# limit's. Then held to scripts/verify/load-thresholds.json: no server
# error by the instance's own count, the clients' error rate, the API's
# p95, the pace kept, no process killed for want of memory nor the
# application started again, and the application's memory at its peak (its cgroup's), said with what held it:
# its processes, or the files they read, which the kernel gives back when
# asked. The thresholds are set from a run on a CI runner: another machine
# gives its own (VERIFY_LOAD_THRESHOLDS, a file of the same shape).
#
# The peak says what the application needs only where its memory is held
# (VERIFY_MEMORY, stack.sh). Free on a machine of 16 GiB, Node.js allows
# itself a heap of 4 GiB and leaves there what is no longer used for as long
# as it likes: one image then peaks anywhere from 400 to 670 MiB, with some
# 170 in use.
#
#   VERIFY_MEMORY=640m scripts/verify/stack.sh up
#   scripts/verify/load.sh                    # ten minutes
#   VERIFY_LOAD_SECONDS=3600 scripts/verify/load.sh
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
here="$root/scripts/verify"
seconds="${VERIFY_LOAD_SECONDS:-600}"
concurrency="${VERIFY_LOAD_CONCURRENCY:-16}"
rps="${VERIFY_LOAD_RPS:-80}"
thresholds="${VERIFY_LOAD_THRESHOLDS:-$here/load-thresholds.json}"
for number in "$seconds" "$concurrency" "$rps"; do
  if ! [[ "$number" =~ ^[0-9]+$ ]]; then
    echo "Not a whole number: $number" >&2
    exit 2
  fi
done
eval "$("$here/stack.sh" env)"
export NODE_EXTRA_CA_CERTS="$VERIFY_CA"

out="$VERIFY_DIR/load"
rm -rf "$out"
mkdir -p "$out"

node "$here/fixture.mjs" limits rate.api=6000

# One line a second, in bytes: the whole, the processes', the files'.
"$here/stack.sh" compose exec -T app sh -c '
  for _ in $(seq "$1"); do
    echo "$(cat /sys/fs/cgroup/memory.current)" \
      $(sed -n "s/^anon //p; s/^file //p" /sys/fs/cgroup/memory.stat)
    sleep 1
  done' memory "$seconds" >"$out/memory.txt" 2>/dev/null &
sampler=$!
trap 'kill "$sampler" 2>/dev/null || true' EXIT

echo "Load: ${seconds} s, ${concurrency} clients, the API paced at ${rps} requests a second, against $VERIFY_URL"
VPS_API_TOKEN="$VERIFY_API_TOKEN" VPS_TABLE_ID="$VERIFY_LOAD_TABLE_ID" \
  node "$root/scripts/vps/load.mjs" --base "$VERIFY_URL" --seconds "$seconds" \
  --concurrency "$concurrency" --api-rps "$rps" --out "$out/load.json"

errors="$({ node "$here/client.mjs" server-errors || true; } | sed -n 's/.*: \([0-9]*\)$/\1/p')"
if ! [[ "$errors" =~ ^[0-9]+$ ]]; then
  echo "The instance's count of server errors could not be read." >&2
  exit 1
fi
peak="$("$here/stack.sh" compose exec -T app cat /sys/fs/cgroup/memory.peak 2>/dev/null || true)"
if ! [[ "$peak" =~ ^[0-9]+$ ]]; then peak=null; fi
# "max" where the application is held to nothing.
limit="$("$here/stack.sh" compose exec -T app cat /sys/fs/cgroup/memory.max 2>/dev/null || true)"
if ! [[ "$limit" =~ ^[0-9]+$ ]]; then limit=null; fi
killed="$("$here/stack.sh" compose exec -T app sed -n 's/^oom_kill //p' /sys/fs/cgroup/memory.events 2>/dev/null || true)"
if ! [[ "$killed" =~ ^[0-9]+$ ]]; then killed=null; fi
# Started again, the application counts from nothing: the engine remembers.
container="$("$here/stack.sh" compose ps --quiet app)"
restarts="$(docker inspect --format '{{.RestartCount}}' "$container" 2>/dev/null || true)"
if ! [[ "$restarts" =~ ^[0-9]+$ ]]; then restarts=null; fi
node --input-type=module -e '
  import { readFileSync, writeFileSync } from "node:fs";
  const [file, rps, errors, peak, limit, killed, restarts, samples] =
    process.argv.slice(1);
  const report = JSON.parse(readFileSync(file, "utf8"));
  report.apiRps = Number(rps);
  report.serverErrors = Number(errors);
  report.memoryPeakBytes = peak === "null" ? null : Number(peak);
  report.memoryLimitBytes = limit === "null" ? null : Number(limit);
  report.memoryKills = killed === "null" ? null : Number(killed);
  report.restarts = restarts === "null" ? null : Number(restarts);
  report.memorySamples = readFileSync(samples, "utf8")
    .split("\n")
    .map((line) => line.split(" ").map(Number))
    .filter((line) => line.length === 3 && line.every(Number.isFinite));
  writeFileSync(file, JSON.stringify(report, null, 2));
' "$out/load.json" "$rps" "$errors" "$peak" "$limit" "$killed" \
  "$restarts" "$out/memory.txt"

node "$here/verdicts.mjs" load "$out/load.json" "$thresholds"
