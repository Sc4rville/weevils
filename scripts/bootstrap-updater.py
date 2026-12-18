"""Refresh only the timer's updater on a clean, externally advanced edge checkout.

Run from the installation root. Supply next.txt and its adjacent .sig from
the setup service. Default is verification only. Never invoke the updater,
installer or service manager, even when the daemon cannot be reached.
"""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile

home = Path.home()
root = Path.cwd()
state = home / ".local/share/weevils"
installed = home / ".local/bin/weevils-update"
config = home / ".config/weevils"


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def read(path):
    require(path.is_file() and not path.is_symlink(), "expected a regular file: " + path.name)
    return path.read_bytes()


def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", "--no-optional-locks", *args],
                                   stderr=subprocess.DEVNULL, timeout=30)


def setting(raw, key, default=""):
    values = re.findall(r"^\s*" + key + r"\s*=([^\n]*)", raw.decode(), re.MULTILINE)
    if not values:
        return default
    fields = shlex.split(values[-1], comments=True)
    require(len(fields) == 1, "invalid " + key)
    return fields[0]


def revision(value):
    require(isinstance(value, str) and re.fullmatch("[0-9a-f]{40}", value), "unknown revision")
    return value


def snapshot():
    svc, env = (read(config / name) for name in ("service.conf", "env"))
    require(Path(setting(svc, "WEEVILS_DIR")).resolve() == root and
            setting(svc, "WEEVILS_DIR").startswith("/"), "wrong installation")
    require(setting(env, "WEEVILS_CHANNEL") == "edge" or
            (not setting(env, "WEEVILS_CHANNEL") and setting(env, "WEEVILS_AUTHOR") == "1"),
            "requires an edge installation")
    port = int(setting(env, "WEEVILS_PORT", "4179"))
    token = state / "local-token"
    require(read(token).strip() and 0 < port < 65536, "missing local authentication")
    h = json.loads(subprocess.check_output([
        "curl", "-q", "--noproxy", "*", "-fsS", "-m", "15", "-H", "@" + str(token),
        f"http://127.0.0.1:{port}/api/health"], stderr=subprocess.DEVNULL, timeout=17))
    live = revision(h["serverCommit"])
    require(h["ok"] is True and all(type(h[k]) is int and h[k] > 0 for k in ("pid", "startedAt")),
            "unverified service")
    target = revision(git("rev-parse", "HEAD").decode().strip())
    require(git("symbolic-ref", "HEAD").strip() == b"refs/heads/next" and
            not git("status", "--porcelain", "--untracked-files=normal"), "requires a clean next checkout")
    raw = read(state / "update.json")
    record = json.loads(raw)
    require(record.get("skip") != target and not os.path.lexists(state / "update.request"),
            "skipped target or pending update request")
    apps = [read(root / d / "build.json") for d in ("dist", "next/dist")]
    for sha in [live, record["current_sha"], record["current_head"], *(json.loads(b)["commit"] for b in apps)]:
        git("merge-base", "--is-ancestor", revision(sha), target)
    before = read(installed)
    after = git("show", target + ":server/weevils-update")
    # A watchdog may have started the checked-out daemon without invoking
    # the installer. In that case only the recorded release owns the timer.
    owners = [live, record["current_sha"]]
    require(before == after or any(git("show", sha + ":server/weevils-update") == before for sha in owners),
            "installed updater differs from the verified versions")
    require(os.access(installed, os.X_OK) and after and read(root / "server/weevils-update") == after,
            "updater source or permissions changed")
    return live, target, before, after, record["current_sha"], h["pid"], h["startedAt"], raw, apps, svc, env


def run(manifest, apply):
    initial = snapshot()
    live, target, before, after, recorded = initial[:5]
    require(read(manifest) == f"weevils-release next {target}\n".encode(), "signed target must equal HEAD")
    with tempfile.TemporaryDirectory() as tmp:
        allowed = Path(tmp) / "allowed"
        sig = Path(tmp) / "manifest.sig"
        sig.write_bytes(read(Path(str(manifest) + ".sig")))
        for sha in {live, target, recorded}:
            key = git("show", sha + ":get/release-key.pub").strip()
            require(key and b"\n" not in key, "invalid release key")
            allowed.write_bytes(b"weevils-release " + key + b"\n")
            subprocess.run(["ssh-keygen", "-Y", "verify", "-f", allowed, "-I", "weevils-release",
                            "-n", "weevils-release", "-s", sig], check=True,
                           input=f"weevils-release next {target}\n".encode(),
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
    if not apply or before == after:
        print("Already current" if before == after else "Verified, no changes", target)
        return
    with tempfile.TemporaryDirectory(dir=installed.parent) as tmp:
        staged = Path(tmp) / "updater"
        staged.write_bytes(after)
        staged.chmod(0o755)
        subprocess.run(["bash", "-n", staged], check=True, stderr=subprocess.DEVNULL)
        backup = state / ("updater-" + hashlib.sha256(before).hexdigest() + ".bak")
        if not os.path.lexists(backup):
            with backup.open("xb") as file:
                file.write(before)
                file.flush()
                os.fsync(file.fileno())
        require(read(backup) == before and read(staged) == after, "backup or staging mismatch")
        require(snapshot() == initial, "installation changed during verification")
        os.replace(staged, installed)
        require(read(installed) == after, "installed updater mismatch")
        print("Updated the updater only", target, "previous file", backup)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    try:
        # Same advisory lock as the timer. Never create a competing macOS lock.
        with (state / "update.lock").open("rb") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            run(args.manifest, args.apply)
    except (OSError, KeyError, TypeError, ValueError, subprocess.SubprocessError) as error:
        # Do not log subprocess arguments, health responses or private config.
        sys.exit("Updater refresh failed: " + (str(error) if type(error) is ValueError else type(error).__name__))
