# vs-seeker

A match log for Pokémon TCG Live that stays on your Mac. A small recorder runs inside the
game and writes each match to a file. The app reads that file.

**Changing the game breaks its terms of service.** Your account could be suspended.

## Set up

Needs Node 22.12 or newer and pnpm to build the app.

    cd desktop
    pnpm install
    pnpm run package   makes desktop/release/mac*/vs-seeker.app

1. Drag `vs-seeker.app` into Applications and open it.
2. Quit the game, click the recorder status at the top right, and choose **Install recorder**.
   If macOS blocks it, allow vs-seeker in System Settings, Privacy & Security, App Management.
3. Open the game. The status changes to **Recording**.

## Development

In `desktop/`:

    pnpm dev           the real thing, with page edits showing up as you save
    pnpm dev --demo    the same, with sample matches
    pnpm start         the real thing, built as it ships
    pnpm demo          sample matches, built as it ships
    pnpm test          parser, store and installer, against a made-up game

**Windows is a stub.** The app opens and can read a `.vs-seeker` folder copied from a Mac, but
it cannot install the recorder. What is left to do is listed in `desktop/src/platform/windows.ts`.

## After a game update

An update replaces the game, which removes the recorder. The page says **Recorder not
installed**; install it again. There is no background process doing this for you.

## Running beside another mod

- `VsSeeker.dll` is one file with one entry in each of the game's two startup lists. Install
  and remove touch only those.
- Harmony is embedded in it, so it keeps working if another mod's uninstaller deletes the
  shared `0Harmony.dll`. cbrew's does.
- cbrew deletes mods named `CbrewTracker*` or `PtcglTracker*`. Keep that in mind if you rename this one.
- Installing does not take cbrew's install lock. Quit cbrew's watcher before you install or
  remove the recorder, so the two never re-sign the game at once.
- It never reads another tracker's data. Only what its own recorder saved is shown.

## Files

    ~/.vs-seeker/events.jsonl    every match, append-only
    ~/.vs-seeker/battlelogs/     one text file per match
    ~/.vs-seeker/edits.json      your notes, deck names and left-out matches
    ~/.vs-seeker/recorder.log    what attached at the last game launch

To uninstall: **Remove recorder** in the app, then delete `~/.vs-seeker` and
`vs-seeker.app`. To get the publisher's signature back, reinstall the game.

## Code

    mod/VsSeeker.cs          the recorder. No networking. Compiles without the game's files
    mod/build.sh             rebuilds desktop/recorder/VsSeeker.dll (brew install mono)
    desktop/ui/              the page. React and Tailwind, built by Vite. Colors and type are in style.css
    desktop/src/main.ts      the window, menus, and the calls the page can make
    desktop/src/events.ts    what the recorder writes. A test keeps it in step with VsSeeker.cs
    desktop/src/log.ts       battle log parser: turn order, prize race, opponent's deck
    desktop/src/store.ts     matches, notes, CSV
    desktop/src/platform/    install, remove and status: everything that differs by system
    tests/run_mod_test.sh    runs the recorder in a mock of the game (needs mono)

`mod/0Harmony.dll` is the copy that shipped with cbrew Tracker, SHA-256
`7b9e756306fa3d7620e02a857c8927a6ab04973f9bd8a77d3866700a6deac55c`. To check it against
the official package:

    curl -sL https://www.nuget.org/api/v2/package/Lib.Harmony/2.4.2 -o h.zip && unzip -qo h.zip -d h && shasum -a 256 h/lib/*/0Harmony.dll
