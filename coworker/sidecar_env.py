"""The environment the sidecar hands to the processes it spawns.

The sidecar's own secrets (the local API token and the fabric identity) stay in the
sidecar: the agent shell and every git, llama.cpp, Homebrew, osascript and OpenShell child
gets the parent environment without them. The user's own keys still pass through.

Deliberately import-light, so modules outside the tools package can use it.
"""

from __future__ import annotations

import os

SIDECAR_ENV_VARS = (
    "COWORKER_API_TOKEN",
    "REGAGENTIC_FABRIC_USERNAME",
    "REGAGENTIC_FABRIC_PASSWORD",
)


def child_env() -> dict[str, str]:
    """The parent environment without OpenWorker's own API and fabric credentials."""
    return {k: v for k, v in os.environ.items() if k not in SIDECAR_ENV_VARS}
