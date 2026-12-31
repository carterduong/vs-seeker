#!/bin/bash
# Runs the real VsSeeker.dll in a mock of the game, under mono.
#   tests/run_mod_test.sh [folder holding CbrewTracker.dll and 0Harmony.dll]
# With the folder, also runs both mods side by side, in both load orders.
# Works in fresh temp folders and deletes nothing.
set -eu
CB="${1:-}"; [ -z "$CB" ] || CB=$(cd "$CB" && pwd)
cd "$(dirname "$0")/fakegame"
SOLO=$(mktemp -d); BOTH=$(mktemp -d)
mcs -nologo -target:library -out:"$SOLO/UnityEngine.CoreModule.dll" Unity.cs
mcs -nologo -target:library -out:"$SOLO/MatchLogic.dll" MatchLogic.cs
mcs -nologo -nowarn:414 -target:library -out:"$SOLO/SharedLogicUtils.dll" Shared.cs
mcs -nologo -nowarn:414,169,649 -target:library -out:"$SOLO/TPCI.RainierClient.dll" -r:"$SOLO/MatchLogic.dll","$SOLO/SharedLogicUtils.dll" Client.cs
mcs -nologo -out:"$SOLO/Host.exe" -r:"$SOLO/MatchLogic.dll","$SOLO/SharedLogicUtils.dll","$SOLO/TPCI.RainierClient.dll" Host.cs
cp ../../desktop/recorder/VsSeeker.dll "$SOLO/"

play() {
  local game="$1"; shift
  H=$(mktemp -d); echo "== $*"
  HOME="$H" mono "$game/Host.exe" "$@"
  for d in .vs-seeker .ptcgl-tracker; do
    if [ -f "$H/$d/events.jsonl" ]; then
      s=$(grep -c match_start "$H/$d/events.jsonl"); e=$(grep -c match_end "$H/$d/events.jsonl")
      echo "$d: $s starts, $e ends"; [ "$s$e" = 33 ] || { echo FAIL; exit 1; }
    fi
  done
  [ -f "$H/.vs-seeker/events.jsonl" ] || { cat "$H/.vs-seeker/recorder.log"; echo "FAIL: nothing recorded"; exit 1; }
  if grep -h ERROR "$H"/.*/*.log; then echo FAIL; exit 1; fi
}
echo "-- alone, with no 0Harmony.dll in the game (what cbrew's uninstaller leaves)"
play "$SOLO" VsSeeker
if [ -n "${SHOW:-}" ]; then cat "$H/.vs-seeker/recorder.log" "$H/.vs-seeker/events.jsonl" "$H/.vs-seeker/battlelogs/aa_1.txt"; fi
if [ -n "$CB" ]; then
  cp "$SOLO"/* "$CB/CbrewTracker.dll" "$CB/0Harmony.dll" "$BOTH/"
  play "$BOTH" CbrewTracker VsSeeker
  play "$BOTH" VsSeeker CbrewTracker
fi
echo PASS
