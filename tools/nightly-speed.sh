#!/usr/bin/env bash
# The night's speed guard on this laptop's GPU (track public #1646): the counter gate, the 60 and 120 lines, and the future-load plan, one folder a night.
#
#   tools/nightly-speed.sh [DIST] [OUT] [COMMIT]   DIST default game/dist (a build with the painted ground ON), OUT default .scratch/nightly-speed/<date>,
#                                                  COMMIT the build's full id: needed unless `pnpm remote` wrote it beside DIST (result.json)
#
# Every step is load-gated by its own tool (milliseconds only at a 1-minute load of 3 or under; the counters at any load). Exit: the worst of the steps (0 ok, 1 a breach, 3 no verdict).
# A breach goes to the pending channel named by SPEED_PENDING_CMD (a command taking one line; unset: nothing is sent). Run it through the night queue.
set -u
cd "$(dirname "$0")/.."
DIST=${1:-game/dist}
OUT=${2:-.scratch/nightly-speed/$(date +%Y-%m-%d)}
mkdir -p "$OUT"
export E2E_GPU=1
# a second run into the same folder must not read the first one's figures for a step that fails
rm -f "$OUT/counter-gate.json" "$OUT/speed-lines.json" "$OUT/history-report.md"
# the build's id is taken before anything runs and kept in the night's folder; with none, the night is measured and not compared
pnpm -s night:history commit --dist "$DIST" ${3:+--commit "$3"} > "$OUT/commit.txt" 2> "$OUT/commit.err" || rm -f "$OUT/commit.txt"
worst=0
# a breach (1) outranks no verdict (3): the night reports the breach
note() { case "$1" in 1) worst=1 ;; 3) [ "$worst" -eq 0 ] && worst=3 ;; esac; }
PEND=${SPEED_PENDING_CMD:-}

pnpm counter:gate --dist "$DIST" --runs 3 --json "$OUT/counter-gate.json" > "$OUT/counter-gate.txt" 2>&1; c1=$?; note $c1
pnpm speed:lines --dist "$DIST" --runs 3 --out "$OUT" --note "nightly $(date +%F)" --pending > "$OUT/speed-lines.txt" 2>&1; c2=$?; note $c2
pnpm feel:split --plan future --dist "$DIST" --out "$OUT/future" --runs 3 > "$OUT/future.txt" 2>&1; c3=$?; note $c3
pnpm feel:split --report "$OUT/future" > "$OUT/future-report.md" 2>&1; c4=$?
pnpm night:history add --night "$OUT" > "$OUT/history.txt" 2>&1; c5=$?; note $c5
if [ "$c5" -eq 1 ] && [ -n "$PEND" ] && [ -x "$PEND" ]; then "$PEND" "night history: a rise since the last night, see $OUT/history-report.md"; fi
if [ "$c1" -eq 1 ] && [ -n "$PEND" ] && [ -x "$PEND" ]; then "$PEND" "counter-gate: a counter rose on the night's build, see $OUT/counter-gate.txt"; fi
echo "counter-gate $c1 | speed-lines $c2 | future-plan $c3 (report $c4) | history $c5 | worst $worst | $OUT"
exit "$worst"
