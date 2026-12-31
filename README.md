# vs-seeker

A match log for Pokémon TCG Live that stays on your Mac. A small recorder runs inside the
game and writes each match to a file. A local page reads that file.

**Changing the game breaks its terms of service.** Your account could be suspended.

## Set up

1. Double-click `Setup.command`. If macOS blocks it, allow it in System Settings, Privacy & Security.
2. In the page that opens, choose **Install recorder**. Quit the game first.
3. Open the game. The top right of the page changes to **Recording**.

To look around first: `python3 app/vs_seeker.py --demo`

## Desktop app

The Electron version, in `desktop/`. It shows the same page and reads the same files as the
Python version, without the local server. Needs Node 22.12 or newer.

    cd desktop
    npm install
    npm run demo       sample matches
    npm start          the real thing
    npm test           parser, store and installer, against a made-up game
    npm run package    makes desktop/release/mac*/vs-seeker.app

**Windows is a stub.** The app opens and can read a `.vs-seeker` folder copied from a Mac, but
it cannot install the recorder. What is left to do is listed in `desktop/src/platform/windows.ts`.

Use one version at a time to install or remove the recorder. Unlike the Python version, this
one does not take cbrew's install lock, so quit cbrew's watcher first if you run it.

The page (`app/static`) and the recorder (`app/VsSeeker.dll`) are shared, and copied in when
the app is built. The Python version can go once this one has been proven in the real game.

    src/main.ts        the window, menus, and the calls the page can make
    src/log.ts         battle log parser
    src/store.ts       matches, notes, CSV
    src/platform/      everything that differs by system

## After a game update

An update replaces the game, which removes the recorder. The page says **Recorder not
installed**; install it again. There is no background process doing this for you.

## Running beside another mod

- `VsSeeker.dll` is one file with one entry in each of the game's two startup lists. Install
  and remove touch only those.
- Harmony is embedded in it, so it keeps working if another mod's uninstaller deletes the
  shared `0Harmony.dll`. cbrew's does.
- cbrew deletes mods named `CbrewTracker*` or `PtcglTracker*`. Keep that in mind if you rename this one.
- Installing takes cbrew's install lock as well, so the two never re-sign the game at once.
- It never reads another tracker's data. Only what its own recorder saved is shown.

## Files

    ~/.vs-seeker/events.jsonl    every match, append-only
    ~/.vs-seeker/battlelogs/     one text file per match
    ~/.vs-seeker/edits.json      your notes, deck names and left-out matches
    ~/.vs-seeker/recorder.log    what attached at the last game launch

To uninstall: **Remove recorder** in the page, then delete `~/.vs-seeker` and
`~/Applications/vs-seeker.app`. To get the publisher's signature back, reinstall the game.

## Code

    mod/VsSeeker.cs     the recorder. No networking. Compiles without the game's files
    mod/build.sh        rebuilds app/VsSeeker.dll (brew install mono)
    app/game.py         install, remove, status
    app/store.py        reads the log: turn order, prize race, opponent's deck
    app/vs_seeker.py     the server. 127.0.0.1 only, standard library only
    app/static/         the page. No framework, no build step
    tests/              python3 tests/test_app.py, and tests/run_mod_test.sh (needs mono)

`mod/0Harmony.dll` is the copy that shipped with cbrew Tracker, SHA-256
`7b9e756306fa3d7620e02a857c8927a6ab04973f9bd8a77d3866700a6deac55c`. To check it against
the official package:

    curl -sL https://www.nuget.org/api/v2/package/Lib.Harmony/2.4.2 -o h.zip && unzip -qo h.zip -d h && shasum -a 256 h/lib/*/0Harmony.dll
