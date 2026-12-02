"""The sidecar's own secrets stay out of the processes it spawns (OW-F-023).

`COWORKER_API_TOKEN` and the fabric identity authenticate the sidecar; a git, llama.cpp,
Homebrew, osascript, ps or OpenShell child that could read them could act as the sidecar.
Each spawn must get an explicit environment without them, keep its own extra variables,
and still pass the user's own keys (the agent shell already does this, see
`test_shell_env_isolation.py`).
"""

from __future__ import annotations

import subprocess
import time

import pytest

from coworker import git_settings, workspace_safety
from coworker.providers import llamacpp_setup
from coworker.sandbox.providers import openshell

SECRETS = {
    "COWORKER_API_TOKEN": "SIDECAR-SECRET",
    "REGAGENTIC_FABRIC_USERNAME": "FABRIC-USER",
    "REGAGENTIC_FABRIC_PASSWORD": "FABRIC-SECRET",
}


@pytest.fixture
def secrets(monkeypatch):
    for name, value in SECRETS.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setenv("OPENAI_API_KEY", "USER-KEY")


@pytest.fixture
def spawned(monkeypatch):
    """Capture every `subprocess.run` / `subprocess.Popen` call's `env` keyword."""
    seen: list[dict] = []

    class _Proc:
        pid = 999_999
        returncode = 1
        stdout = iter(())

        def __init__(self, *args, **kwargs):
            seen.append(kwargs)

        def poll(self):
            return 1

        def wait(self, *a, **kw):
            return 1

        def kill(self):
            pass

        def terminate(self):
            pass

    def _run(*args, **kwargs):
        seen.append(kwargs)
        return subprocess.CompletedProcess(args[0], 1, stdout="", stderr="")

    monkeypatch.setattr(subprocess, "run", _run)
    monkeypatch.setattr(subprocess, "Popen", _Proc)
    return seen


def _clean(call: dict, **extras: str) -> None:
    env = call.get("env")
    assert env is not None, "the spawn inherits the whole environment implicitly"
    for name in SECRETS:
        assert name not in env, f"{name} reached the child process"
    for value in SECRETS.values():
        assert value not in env.values()
    assert env.get("PATH"), "PATH must still reach the child"
    assert env.get("OPENAI_API_KEY") == "USER-KEY", "the user's own keys must still pass"
    for name, value in extras.items():
        assert env.get(name) == value, f"the spawn's own {name} was lost"


def test_git_settings_git_withholds_the_sidecar_secrets(secrets, spawned, tmp_path):
    git_settings._git(["config", "--list"], tmp_path)
    assert len(spawned) == 1
    _clean(spawned[0], LC_ALL="C", GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0")


def test_workspace_safety_git_withholds_the_sidecar_secrets(secrets, spawned, tmp_path):
    workspace_safety.run_git(["status", "--porcelain"], tmp_path)
    assert len(spawned) == 1
    _clean(spawned[0], GIT_OPTIONAL_LOCKS="0")


@pytest.fixture
def openshell_here(monkeypatch):
    """`openshell`, `docker` and friends found on PATH, without installing them."""
    monkeypatch.setattr(openshell.shutil, "which", lambda name: f"/opt/bin/{name}")


def test_openshell_cli_withholds_the_sidecar_secrets(secrets, spawned, openshell_here):
    openshell._cli("status", check=False)
    assert len(spawned) == 1
    _clean(spawned[0], NO_COLOR="1")


def test_openshell_image_inspect_withholds_the_sidecar_secrets(secrets, spawned, openshell_here, monkeypatch):
    monkeypatch.setattr(openshell, "image_tool", lambda: "docker")
    openshell.image_present("example/image:1")
    assert len(spawned) == 1
    _clean(spawned[0])


def test_openshell_denial_log_withholds_the_sidecar_secrets(secrets, spawned, openshell_here):
    openshell.DenialLog("ow-test").stop()
    assert len(spawned) == 1
    _clean(spawned[0], NO_COLOR="1")


def test_llama_version_probe_withholds_the_sidecar_secrets(secrets, spawned):
    llamacpp_setup.llama_version("/opt/bin/llama-server")
    assert len(spawned) == 1
    _clean(spawned[0])


def test_llama_server_ps_check_withholds_the_sidecar_secrets(secrets, spawned):
    llamacpp_setup._is_llama_server(999_999)
    assert len(spawned) == 1
    _clean(spawned[0])


def test_pick_gguf_file_osascript_withholds_the_sidecar_secrets(secrets, spawned, monkeypatch):
    monkeypatch.setattr(llamacpp_setup.sys, "platform", "darwin")
    llamacpp_setup.pick_gguf_file()
    assert len(spawned) == 1
    _clean(spawned[0])


@pytest.fixture
def runner(tmp_path, monkeypatch):
    monkeypatch.setenv("COWORKER_STATE_DIR", str(tmp_path / "state"))
    r = llamacpp_setup.LlamaCppRunner()
    yield r
    end = time.monotonic() + 10
    while r.busy() and time.monotonic() < end:
        time.sleep(0.05)
    r.shutdown()


def _settle(r: llamacpp_setup.LlamaCppRunner) -> None:
    end = time.monotonic() + 10
    while r.busy() and time.monotonic() < end:
        time.sleep(0.05)


def test_brew_install_withholds_the_sidecar_secrets(secrets, spawned, runner, monkeypatch):
    monkeypatch.setattr(llamacpp_setup, "find_brew", lambda: "/opt/bin/brew")
    runner.install()
    _settle(runner)
    assert len(spawned) == 1
    _clean(spawned[0], HOMEBREW_NO_ENV_HINTS="1", NONINTERACTIVE="1")
    assert spawned[0]["env"]["PATH"].startswith(":".join(llamacpp_setup._BIN_DIRS))


def test_llama_server_and_its_watcher_withhold_the_sidecar_secrets(secrets, spawned, runner, monkeypatch, tmp_path):
    monkeypatch.setattr(llamacpp_setup, "find_llama_server", lambda: "/opt/bin/llama-server")
    model = tmp_path / "m.gguf"
    model.write_bytes(b"GGUF")
    runner.start({"kind": "file", "path": str(model)})
    _settle(runner)
    assert len(spawned) == 2, "llama-server and the watcher that ends it"
    for call in spawned:
        _clean(call)
