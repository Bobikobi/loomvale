#!/bin/bash
# jobs.sh OUT DIST_DEVELOP DIST_JUMP DIST_WORK DIST_BEFORE : three jobs in their order, one browser at a time, stepped clock (the load does not matter)
set -u
export E2E_GPU=1
O=$1 DEV=$2 JUMP=$3 WORK=$4 BEFORE=$5
f2="pnpm exec tsx rig/film2.ts" f3="pnpm exec tsx rig/film3.ts"
$f2 "$JUMP" "$O/cells-new" "" 31,32,33,34; echo "exit $?"
$f2 "$DEV" "$O/cells-dev" "" 31,32,33,34; echo "exit $?"
echo "JOB 1 DONE (four jumps)"
$f3 "$WORK" "$O/work-new"; echo "exit $?"
$f3 "$DEV" "$O/work-old"; echo "exit $?"
echo "JOB 2 DONE (work out of a run)"
export SEEN=1
S=01,02,03,05,06,07,08,09,10,11,12,13,14,15,16,17,18,19
$f2 "$JUMP" "$O/film-new" "" $S; echo "exit $?"
$f2 "$BEFORE" "$O/film-old" "" $S; echo "exit $?"
echo "JOB 3 DONE (the jump film)"
