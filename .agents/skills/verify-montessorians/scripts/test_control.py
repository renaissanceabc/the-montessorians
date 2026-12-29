import io
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

os.environ["VERIFY_PORT"] = "3010"
import control as c


class Wrapper(unittest.TestCase):
    def test_relative_invocation_ignores_foreign_cdpath(self):
        with tempfile.TemporaryDirectory() as tmp:
            local, foreign = Path(tmp) / "local", Path(tmp) / "foreign"
            for checkout in (local, foreign):
                scripts = checkout / "scripts"
                scripts.mkdir(parents=True)
                shutil.copy(c.SCRIPT.with_suffix(".sh"), scripts)
                (scripts / "control.py").write_text(f"print({checkout.name!r})")
            output = subprocess.check_output(
                ["scripts/control.sh", "doctor"], cwd=local,
                env=dict(os.environ, CDPATH=str(foreign)), text=True)
            self.assertEqual(output.strip(), "local")


class Ownership(unittest.TestCase):
    def mock(self, target, **kwargs):
        p = patch(target, **kwargs)
        self.addCleanup(p.stop)
        return p.start()

    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(work.name)
        self.mock("control.ROOT", new=Path.cwd())
        self.mock("control.APP", new=Path.cwd())
        Path("node_modules").mkdir()
        self.kill = self.mock("control.os.killpg")
        self.mock("control.signal.signal")
        self.mock("control.os.getpid", return_value=42)
        self.mock("control.os.getsid", return_value=42)
        self.group = self.mock("control.os.getpgrp", return_value=42)
        self.owner = self.mock("control.os.getpgid", return_value=42)
        self.inspect = self.mock("control.subprocess.run")
        self.inspect.return_value = Mock(returncode=0, stderr="", stdout=f"p43\nf5\nn*:{c.PORT}\n")
        self.ps = self.mock("control.subprocess.check_output", return_value="1 2")
        self.mock("control.time.sleep")
        self.spawn = self.mock("control.subprocess.Popen")
        self.socket = self.mock("control.socket.socket")
        c.STATE.mkdir(parents=True)
        self.run_id = c.identity()
        c.MANIFEST.write_text(json.dumps(self.run_id))
        c.LOG.write_text(f"{self.run_id['run']}\nGenerated\nhttp://localhost:{c.PORT}\n")
        self.mock("control.os.fstat", return_value=c.LOG.stat())

    def send(self, action="stop", **changes):
        conn = Mock()
        msg = dict(action=action, launch={**self.run_id, **changes})
        conn.makefile.return_value = io.BytesIO(json.dumps(msg).encode())
        c.handle(conn, self.run_id)
        conn.sendall.assert_called_with(b"ok")

    def reject(self):
        for action in ("doctor", "stop"):
            with self.assertRaises((RuntimeError, OSError, ValueError)):
                self.send(action)
        self.kill.assert_not_called()
        self.assertTrue(c.MANIFEST.exists())

    def test_own_group_only(self):
        self.send("doctor")
        self.kill.assert_not_called()
        self.send()
        self.kill.assert_called_once_with(0, signal.SIGTERM)

    def test_wrong_identity(self):
        for change in (dict(root="/other"), dict(port="0"), dict(pid=1), dict(run="old")):
            with self.assertRaises(RuntimeError):
                self.send(**change)
        self.group.return_value = 99
        self.reject()

    def test_replaced_record(self):
        c.MANIFEST.write_text(json.dumps(c.identity()))
        self.reject()

    def test_log(self):
        for text in ("old", "EADDRINUSE", "Generated localhost:30100"):
            c.LOG.write_text(self.run_id["run"] + "\n" + text)
            self.reject()
        c.LOG.rename("saved")
        c.LOG.write_bytes(Path("saved").read_bytes())
        self.reject()

    def test_listener(self):
        self.owner.return_value = 99
        self.reject()
        self.inspect.return_value.stdout += f"p44\nf6\nn[::1]:{c.PORT}\n"
        self.owner.side_effect = lambda pid: 42 if pid == 43 else 99
        self.reject()
        self.owner.side_effect = ProcessLookupError()
        self.reject()
        self.inspect.return_value.stdout = "p43\nf5\nn*:80\n"
        self.reject()
        self.inspect.side_effect = FileNotFoundError()
        self.reject()

    def test_failed_signal_has_no_fallback(self):
        self.kill.side_effect = PermissionError()
        with self.assertRaises(PermissionError):
            self.send()
        self.kill.assert_called_once_with(0, signal.SIGTERM)
        self.assertTrue(c.MANIFEST.exists())

    def test_doctor(self):
        request = self.mock("control.request")
        page = self.mock("control.page")
        self.ps.side_effect = [b"", "head"]
        c.doctor(self.run_id)
        self.assertEqual(page.call_count, 2)
        self.assertEqual(request.call_count, 2)
        self.kill.assert_not_called()

    def test_partial_listener_inventory(self):
        result = self.inspect.return_value
        owned = result.stdout
        for partial in ("p44", "p44\nf6", "f6", "p44\nf6\nnunknown", "unknown"):
            result.stdout = owned + partial + "\n"
            self.reject()

    def test_truncated_foreign_port(self):
        result = self.inspect.return_value
        result.stdout += "p44\nf6\nn[::1]:301"
        self.owner.side_effect = lambda pid: 42 if pid == 43 else 99
        self.reject()

    def test_empty_inventory_and_inspection_errors(self):
        result = self.inspect.return_value
        result.returncode, result.stdout = 1, ""
        self.assertEqual(c.listeners(), set())
        self.reject()
        for code, diagnostic in ((0, ""), (1, "permission denied"), (2, "")):
            result.returncode, result.stderr = code, diagnostic
            with self.assertRaises(RuntimeError):
                c.listeners()

    def test_replaced_socket_and_reused_peer_pid(self):
        client = self.socket.return_value.__enter__.return_value
        client.recv.return_value = b"ok"
        peer = self.mock("control.peer_pid", return_value=99)
        self.owner.side_effect = lambda pid: pid
        c.os.getsid.side_effect = lambda pid: pid
        for pid, greeting in ((99, self.run_id["run"]), (42, "old")):
            peer.return_value = pid
            for action in ("doctor", "stop"):
                client.makefile.return_value = io.BytesIO(greeting.encode() + b"\n")
                with self.assertRaises(RuntimeError):
                    c.request(self.run_id, action)
        client.sendall.assert_not_called()
        client.makefile.return_value = io.BytesIO(self.run_id["run"].encode() + b"\n")
        c.request(self.run_id, "doctor")
        client.sendall.assert_called_once()

    def test_kernel_peer_credentials(self):
        client = Mock()
        self.mock("control.sys.platform", new="darwin")
        client.getsockopt.return_value = 42
        self.assertEqual(c.peer_pid(client), 42)
        client.getsockopt.assert_called_once_with(0, 2)
        with patch("control.sys.platform", "linux"), patch.object(c.socket, "SO_PEERCRED", 17, create=True):
            client.getsockopt.return_value = c.struct.pack("iII", 42, 7, 8)
            self.assertEqual(c.peer_pid(client), 42)

    def test_dead_leader(self):
        self.socket.return_value.__enter__.return_value.connect.side_effect = ConnectionRefusedError()
        for action in (c.doctor, c.stop):
            with self.assertRaises(ConnectionRefusedError):
                action(self.run_id)
        self.ps.assert_not_called()
        self.kill.assert_not_called()
        self.assertTrue(c.MANIFEST.exists())

    def test_failed_stop_retains_record_and_log(self):
        self.mock("control.request")
        for groups in ("1 42", "1 2", ""):
            self.ps.return_value = groups
            with self.assertRaises(RuntimeError):
                c.stop(self.run_id)
            self.assertTrue(c.MANIFEST.exists() and c.LOG.exists())
        self.inspect.return_value = Mock(returncode=1, stdout="", stderr="")
        self.ps.return_value = "1 2"
        c.stop(self.run_id)
        self.assertFalse(c.STATE.exists())
        self.assertEqual(len(list(Path(".verify").glob("stopped-*/server.log"))), 1)

    def test_launch(self):
        with self.assertRaises(RuntimeError):
            c.launch()
        self.inspect.return_value = Mock(returncode=1, stdout="", stderr="")
        with self.assertRaises(FileExistsError):
            c.launch()
        self.spawn.assert_not_called()
        c.STATE.rename("saved")
        self.spawn.return_value = Mock(pid=42)
        self.spawn.return_value.poll.return_value = None
        request = self.mock("control.request")
        self.mock("control.page")
        c.launch()
        self.assertTrue(self.spawn.call_args.kwargs["start_new_session"])
        run = json.loads(c.MANIFEST.read_text())
        self.assertNotEqual(run["run"], self.run_id["run"])
        request.assert_called_with(run, "doctor")
        self.assertEqual(request.call_count, 2)


if __name__ == "__main__":
    unittest.main()
