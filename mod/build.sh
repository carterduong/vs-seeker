#!/bin/bash
# Rebuild desktop/recorder/VsSeeker.dll. Needs mono's compiler (brew install mono). Needs no game files.
set -eu
cd "$(dirname "$0")"
T=$(mktemp -d)
mcs -nologo -target:library -out:"$T/UnityEngine.CoreModule.dll" UnityStub.cs
mcs -nologo -target:library -optimize+ -out:../desktop/recorder/VsSeeker.dll \
    -r:"$T/UnityEngine.CoreModule.dll" -r:0Harmony.dll -resource:0Harmony.dll VsSeeker.cs
echo "built desktop/recorder/VsSeeker.dll"
