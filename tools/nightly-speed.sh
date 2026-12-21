#!/usr/bin/env bash
# The night's speed guard on this laptop's GPU (track public #1646): the counter gate, the 60 and 120 lines, and the future-load plan, one folder a night.
#
#   tools/nightly-speed.sh [DIST] [OUT]      DIST default game/dist (a build with the painted ground ON), OUT default .scratch/nightly-speed/<date>
#
# Every step is load-gated by its own tool (milliseconds only at a 1-minute load of 3 or under; the counters at any load). Exit: the worst of the steps (0 ok, 1 a breach, 3 no verdict).
# A breach writes one line to $SPEED_PENDING when it is set (the manager's pending channel). Run it through ~/.claude/tools/heavy.sh, in the background.
set -u
cd "$(dirname "$0")/.."
DIST=${1:-game/dist}
OUT=${2:-.scratch/nightly-speed/$(date +%Y-%m-%d)}
mkdir -p "$OUT"
export E2E_GPU=1
worst=0
note() { if [ "$1" -gt "$worst" ] && [ "$1" -ne 2 ]; then worst=$1; fi; }
pend=()
[ -n "${SPEED_PENDING:-}" ] && pend=(--pending "$SPEED_PENDING")

pnpm counter:gate --dist "$DIST" --runs 3 --json "$OUT/counter-gate.json" > "$OUT/counter-gate.txt" 2>&1; c1=$?; note $c1
pnpm speed:lines --dist "$DIST" --runs 3 --out "$OUT" --note "nightly $(date +%F)" "${pend[@]}" > "$OUT/speed-lines.txt" 2>&1; c2=$?; note $c2
pnpm feel:split --plan future --dist "$DIST" --out "$OUT/future" --runs 3 > "$OUT/future.txt" 2>&1; c3=$?; note $c3
pnpm feel:split --report "$OUT/future" > "$OUT/future-report.md" 2>&1; c4=$?
if [ "$c1" -eq 1 ] && [ -n "${SPEED_PENDING:-}" ]; then echo "$(date -Is) counter-gate: a counter rose, see $OUT/counter-gate.txt" >> "$SPEED_PENDING"; fi
echo "counter-gate $c1 | speed-lines $c2 | future-plan $c3 (report $c4) | worst $worst | $OUT"
exit "$worst"
