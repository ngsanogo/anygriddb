#!/usr/bin/env bash
# Load on the stack scripts/verify/stack.sh started, for a fixed time,
# with scripts/vps/load.mjs: clients that ask /health, write a row and
# read a page of rows through the public API, over and over. The API's
# limit is raised to its top first, as an operator does for many people
# behind one address, so that the load is the instance's and not the
# limit's. Then held to scripts/verify/load-thresholds.json: no server
# error by the instance's own count, the clients' error rate, the API's
# p95, the pace kept, and the application's memory at its peak (its
# cgroup's), said with what held it: its processes, or the files they read,
# which the kernel gives back when asked. The thresholds are set from a run
# on a CI runner: another machine gives its own (VERIFY_LOAD_THRESHOLDS, a
# file of the same shape).
#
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
node --input-type=module -e '
  import { readFileSync, writeFileSync } from "node:fs";
  const [file, rps, errors, peak, samples] = process.argv.slice(1);
  const report = JSON.parse(readFileSync(file, "utf8"));
  report.apiRps = Number(rps);
  report.serverErrors = Number(errors);
  report.memoryPeakBytes = peak === "null" ? null : Number(peak);
  report.memorySamples = readFileSync(samples, "utf8")
    .split("\n")
    .map((line) => line.split(" ").map(Number))
    .filter((line) => line.length === 3 && line.every(Number.isFinite));
  writeFileSync(file, JSON.stringify(report, null, 2));
' "$out/load.json" "$rps" "$errors" "$peak" "$out/memory.txt"

node "$here/verdicts.mjs" load "$out/load.json" "$thresholds"
