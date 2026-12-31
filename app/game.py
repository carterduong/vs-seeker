"""Put the recorder into Pokemon TCG Live on macOS, take it out, and say how it is doing.

Only vs-seeker's own file and manifest entries are ever touched, so other mods are left as
they were. A failed install puts back every byte it changed, signature included.
"""
import contextlib
import fcntl
import glob
import json
import os
import plistlib
import re
import shutil
import subprocess
import tempfile
import unicodedata

HOME = os.path.expanduser("~")
DATA = os.path.join(HOME, ".vs-seeker")
CBREW = os.path.join(HOME, ".ptcgl-tracker")
HERE = os.path.dirname(os.path.abspath(__file__))
DLL = os.path.join(HERE, "VsSeeker.dll")
HOOKS = ("OnMatchCreation", "StartVersusScene", "LoadEndBattleScreen", "UpdateInfoCache")

ENTRY = {"assemblyName": "VsSeeker", "nameSpace": "VsSeeker", "className": "Bootstrap",
         "methodName": "Init", "loadTypes": 1, "isUnityClass": False}


class Problem(Exception):
    """Something the person can act on. The message is shown as it is."""


def find_game():
    """The game's .app, or None."""
    chosen = os.environ.get("VS_SEEKER_GAME")
    spots = [chosen] if chosen else [
        os.path.join(root, name) for root in ("/Applications", os.path.join(HOME, "Applications"))
        for name in ("Pok*mon TCG Live.app", "Pok*mon Trading Card Game Live.app")]
    for spot in spots:
        for app in ([spot] if chosen else glob.glob(spot)):
            if os.path.isdir(os.path.join(app, "Contents/Resources/Data/Managed")):
                return app
    return None


def _paths(app):
    data = os.path.join(app, "Contents/Resources/Data")
    return {"dll": os.path.join(data, "Managed/VsSeeker.dll"),
            "assemblies": os.path.join(data, "ScriptingAssemblies.json"),
            "startup": os.path.join(data, "RuntimeInitializeOnLoads.json")}


def _load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _save(path, value):
    tmp = path + ".vs-seeker-tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(value, fh)
    os.replace(tmp, path)


def _bytes(path):
    with open(path, "rb") as fh:
        return fh.read()


def running(app):
    """Is the game or its updater open? Yes when it cannot be determined."""
    try:
        out = subprocess.run(["ps", "-axo", "comm="], capture_output=True, text=True, timeout=10)
    except Exception:
        return True
    if out.returncode or not out.stdout.strip():
        return True
    inside = unicodedata.normalize("NFC", os.path.join(app, "Contents") + "/")
    return any(unicodedata.normalize("NFC", line.strip()).startswith(inside)
               for line in out.stdout.splitlines())


def _registered(app):
    p = _paths(app)
    try:
        return ("VsSeeker.dll" in _load(p["assemblies"]).get("names", [])
                and any(e.get("assemblyName") == "VsSeeker" for e in _load(p["startup"]).get("root", [])))
    except (OSError, ValueError):
        return False


def status():
    """state: no-game, missing, outdated, unproven, broken or ok."""
    app = find_game()
    out = {"state": "no-game", "game": app, "missing_hooks": [], "running": False}
    if not app:
        return out
    out["running"] = running(app)
    dll = _paths(app)["dll"]
    if not os.path.isfile(dll) or not _registered(app):
        out["state"] = "missing"
    elif _bytes(dll) != _bytes(DLL):
        out["state"] = "outdated"
    else:
        log = os.path.join(DATA, "recorder.log")
        # A log older than the installed file describes some earlier launch.
        if not os.path.isfile(log) or os.path.getmtime(log) < os.path.getctime(dll):
            out["state"] = "unproven"
        else:
            with open(log, encoding="utf-8", errors="replace") as fh:
                attached = set(re.findall(r"^INFO attached (\S+)", fh.read(), re.M))
            out["missing_hooks"] = [h for h in HOOKS if h not in attached]
            out["state"] = "broken" if out["missing_hooks"] else "ok"
    return out


@contextlib.contextmanager
def _exclusive():
    """One writer at a time. Takes cbrew's lock file too, so two re-signs never overlap.

    That lock is the only thing here that touches cbrew's folder. Its data is never read.
    """
    os.makedirs(DATA, exist_ok=True)
    held = [open(os.path.join(DATA, "install.lock"), "w")]
    if os.path.isdir(CBREW):
        held.append(open(os.path.join(CBREW, "modinstall.lock"), "a"))
    try:
        for fh in held:
            fcntl.flock(fh, fcntl.LOCK_EX)
        yield
    finally:
        for fh in held:
            fh.close()


def _sign(app):
    """Re-sign after changing the bundle, keeping the game's entitlements.

    Without them the game cannot start on Apple silicon, so failing to read them stops here.
    """
    got = subprocess.run(["codesign", "-d", "--entitlements", ":-", app], capture_output=True, timeout=120)
    try:
        entitlements = plistlib.loads(got.stdout) if got.returncode == 0 else None
    except Exception:
        entitlements = None
    if not entitlements:
        raise Problem("Could not read the game's permissions, and re-signing without them would stop "
                      "it launching. Nothing was changed.")
    with tempfile.NamedTemporaryFile(suffix=".plist") as fh:
        plistlib.dump(entitlements, fh)
        fh.flush()
        signed = subprocess.run(["codesign", "--force", "--sign", "-", "--entitlements", fh.name, app],
                                capture_output=True, text=True, timeout=600)
    if signed.returncode == 0:
        signed = subprocess.run(["codesign", "--verify", "--strict", app],
                                capture_output=True, text=True, timeout=600)
    if signed.returncode:
        raise Problem("macOS could not re-sign the game, so the change was undone. " + signed.stderr.strip())


def _change(edit):
    """Run edit(app, paths) against a closed game, re-sign, and undo everything on failure."""
    app = find_game()
    if not app:
        raise Problem("Pokemon TCG Live was not found in Applications.")
    with _exclusive():
        if running(app):
            raise Problem("Quit Pokemon TCG Live first, then try again.")
        p = _paths(app)
        with open(os.path.join(app, "Contents/Info.plist"), "rb") as fh:
            binary = os.path.join(app, "Contents/MacOS", plistlib.load(fh)["CFBundleExecutable"])
        seal = os.path.join(app, "Contents/_CodeSignature/CodeResources")
        touched = list(p.values()) + [binary, seal]
        with tempfile.TemporaryDirectory() as keep:
            for i, path in enumerate(touched):
                if os.path.exists(path):
                    shutil.copy2(path, os.path.join(keep, str(i)))
            try:
                edit(p)
                _sign(app)
            except Exception as why:
                for i, path in enumerate(touched):
                    saved = os.path.join(keep, str(i))
                    if os.path.exists(saved):
                        # If macOS blocked the edit it would block this write too.
                        if os.path.exists(path) and _bytes(saved) == _bytes(path):
                            continue
                        # New file, then swap: never write into a signed binary in place.
                        shutil.copy2(saved, path + ".vs-seeker-tmp")
                        os.replace(path + ".vs-seeker-tmp", path)
                    elif os.path.exists(path):
                        os.remove(path)
                if isinstance(why, PermissionError):
                    raise Problem("macOS blocked the change. In System Settings, open Privacy & Security, "
                                  "then App Management, and allow vs-seeker (or Terminal). Then try again.")
                raise


def _unregister(p):
    a = _load(p["assemblies"])
    # names and types are parallel lists and must stay in step.
    pairs = [(n, t) for n, t in zip(a["names"], a["types"]) if n != "VsSeeker.dll"]
    a["names"], a["types"] = [n for n, _ in pairs], [t for _, t in pairs]
    s = _load(p["startup"])
    s["root"] = [e for e in s["root"] if e.get("assemblyName") != "VsSeeker"]
    return a, s


def install():
    def edit(p):
        a, s = _unregister(p)
        a["names"].append("VsSeeker.dll")
        a["types"].append(16)          # what the game's own assemblies use
        s["root"].append(dict(ENTRY))
        shutil.copyfile(DLL, p["dll"] + ".vs-seeker-tmp")
        os.replace(p["dll"] + ".vs-seeker-tmp", p["dll"])
        _save(p["assemblies"], a)
        _save(p["startup"], s)
    _change(edit)


def remove():
    def edit(p):
        a, s = _unregister(p)
        _save(p["assemblies"], a)
        _save(p["startup"], s)
        if os.path.exists(p["dll"]):
            os.remove(p["dll"])
    _change(edit)
