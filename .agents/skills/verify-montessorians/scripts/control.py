"""A detached session leader is the only process allowed to stop its own group."""

import contextlib
import json
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import struct
import subprocess
import sys
import time

SCRIPT = Path(__file__).resolve()
ROOT = SCRIPT.parents[4]
APP = ROOT / "apps/app"
PORT = os.environ.get("VERIFY_PORT", "3010")
BASE = f"http://localhost:{PORT}"
STATE = Path(".verify") / f"server-{PORT}"
LOG = STATE / "server.log"
MANIFEST = STATE / "launch.json"
SOCKET = str(STATE / "control.sock")


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def listeners():
    # Inspect both address families. Never interpret a failed inspection as a free port.
    result = subprocess.run(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-T", "-Fpfn"],
                            capture_output=True, text=True, timeout=5)
    # lsof returns 1 with no output for an empty selection. Errors emit diagnostics.
    if result.returncode == 1 and not result.stdout and not result.stderr:
        return set()
    require(result.returncode == 0 and not result.stderr, "cannot verify TCP listeners")
    require(result.stdout.endswith("\n"), "unterminated listener inventory")
    owners = set()
    pid = None
    complete = True
    pending_file = False
    for line in result.stdout.splitlines():
        if re.fullmatch(r"p[1-9][0-9]*", line):
            require(complete, "incomplete listener process")
            pid = int(line[1:])
            complete = False
        elif re.fullmatch(r"f[0-9]+", line):
            require(pid and not pending_file, "incomplete listener descriptor")
            pending_file = True
            complete = False
        elif re.fullmatch(r"n.+:[0-9]+", line):
            require(pending_file, "listener without a descriptor")
            if line.endswith(":" + PORT):
                owners.add(pid)
            complete = True
            pending_file = False
        else:
            raise RuntimeError("unknown listener record")
    require(pid and complete, "incomplete listener inventory")
    return owners


def identity(run_id=None):
    return dict(root=str(ROOT), port=PORT, pid=os.getpid(), run=run_id or secrets.token_hex(16))


def verify(run):
    require(run == json.loads(MANIFEST.read_text()), "launch record changed")
    require(run["pid"] == os.getpid() == os.getpgrp() == os.getsid(0),
            "not the original session leader")
    require(ROOT.samefile(".") and os.path.samestat(LOG.stat(), os.fstat(1)) and not LOG.is_symlink(),
            "checkout or log changed")
    log = LOG.read_text(errors="replace")
    require(log.startswith(run["run"] + "\n") and "EADDRINUSE" not in log
            and "Generated" in log and re.search(rf"localhost:{PORT}(?![0-9])", log),
            "missing or stale startup log")
    owners = listeners()
    require(owners and all(os.getpgid(pid) == os.getpid() for pid in owners),
            "missing or foreign listener")


def handle(conn, run):
    conn.settimeout(10)
    conn.sendall(run["run"].encode() + b"\n")
    request = json.loads(conn.makefile("rb").readline(4096))
    require(request["launch"] == run, "wrong launch")
    verify(run)
    if request["action"] == "stop":
        # Zero always targets our own live group, even if a recorded PID was reused.
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        os.killpg(0, signal.SIGTERM)
    conn.sendall(b"ok")


def supervise(run_id):
    run = identity(run_id)
    require(os.getpid() == os.getpgrp() == os.getsid(0), "no private session")
    with socket.socket(socket.AF_UNIX) as server:
        server.bind(SOCKET)
        server.listen()
        server.settimeout(1)
        print(run_id, flush=True)
        subprocess.run(["node", "scripts/generate-content.mjs"], cwd=APP, check=True)
        child = subprocess.Popen(["bunx", "next", "dev", "-p", PORT, "--turbopack"], cwd=APP)
        while child.poll() is None:
            try:
                conn, _ = server.accept()
            except socket.timeout:
                continue
            with conn:
                try:
                    handle(conn, run)
                except (OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
                    with contextlib.suppress(OSError):
                        conn.sendall(str(error).encode()[:512])


def peer_pid(client):
    if sys.platform == "darwin":
        # Darwin sys/un.h: SOL_LOCAL, LOCAL_PEERPID.
        return client.getsockopt(0, 2)
    if sys.platform == "linux":
        credentials = client.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12)
        return struct.unpack("iII", credentials)[0]
    raise RuntimeError("cannot identify the control socket peer")


def request(run, action):
    require(run["root"] == str(ROOT) and run["port"] == PORT, "wrong checkout or port")
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(12)
        client.connect(SOCKET)
        pid = peer_pid(client)
        require(pid > 1 and pid == run["pid"] == os.getpgid(pid) == os.getsid(pid),
                "wrong control socket peer")
        # Require the leader to identify this launch before revealing the record.
        greeting = client.makefile("rb").readline(64)
        require(greeting == run["run"].encode() + b"\n", "wrong launch")
        client.sendall(json.dumps(dict(launch=run, action=action)).encode() + b"\n")
        reply = client.recv(512)
        require(reply == b"ok", reply.decode() or "no reply from launch")


def page(path, marker):
    body = subprocess.check_output(["curl", "-q", "--noproxy", "*", "-sf",
                                    "--max-time", "20", BASE + path])
    require(marker in body, f"{path} did not render")


def launch():
    require(not listeners(), f"port {PORT} is busy")
    if not (APP / "node_modules").is_dir():
        subprocess.run(["bun", "install", "--frozen-lockfile"], check=True)
    STATE.mkdir(parents=True, mode=0o700)
    run = identity()
    with LOG.open("xb") as log:
        leader = subprocess.Popen([sys.executable, "-I", SCRIPT, "_serve", run["run"]],
                                  start_new_session=True, stdin=subprocess.DEVNULL,
                                  stdout=log, stderr=log)
    run["pid"] = leader.pid
    MANIFEST.write_text(json.dumps(run))
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        require(leader.poll() is None, f"launch exited, see {LOG}")
        try:
            request(run, "doctor")
            page("/maria-montessori", b"Maria Montessori")
            request(run, "doctor")
            print(f"ready at {BASE} (group {leader.pid}, log {LOG})")
            return
        except (OSError, RuntimeError, subprocess.SubprocessError):
            time.sleep(2)
    raise RuntimeError(f"not ready, see {LOG}")


def doctor(run):
    request(run, "doctor")
    newer = subprocess.check_output(["find", "data", "images", "-type", "f", "-newer", MANIFEST])
    require(not newer, "content changed since launch")
    page("/maria-montessori", b"Maria Montessori")
    page("/api/reconcile", b'"name"')
    request(run, "doctor")
    print("verified", BASE, subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip())


def stop(run):
    request(run, "stop")
    for _ in range(10):
        groups = subprocess.check_output(["ps", "-ax", "-o", "pgid="], text=True).split()
        require(groups and all(group.isdigit() for group in groups), "unknown process groups")
        if str(run["pid"]) not in groups and not listeners():
            require(json.loads(MANIFEST.read_text()) == run, "launch record changed")
            STATE.rename(STATE.with_name("stopped-" + run["run"]))
            print("stopped, evidence kept in .verify/")
            return
        time.sleep(1)
    raise RuntimeError("shutdown unconfirmed, evidence retained")


def main(action):
    require(PORT.isascii() and PORT.isdigit() and 0 < int(PORT) <= 65535
            and str(int(PORT)) == PORT, "invalid VERIFY_PORT")
    os.chdir(ROOT)
    os.umask(0o077)
    require(STATE.resolve() == ROOT / STATE, "unexpected state path")
    if action == "_serve" and len(sys.argv) == 3:
        supervise(sys.argv[2])
    elif action == "launch":
        launch()
    elif action == "stop" and not STATE.exists():
        require(not listeners(), "no launch record for this listener")
        print("nothing to stop in this checkout")
    elif action in ("doctor", "stop"):
        run = json.loads(MANIFEST.read_text())
        (doctor if action == "doctor" else stop)(run)
    else:
        raise RuntimeError("usage: control.sh launch|doctor|stop")


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        sys.exit(f"verification failed: {error}")
