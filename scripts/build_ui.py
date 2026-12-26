"""Build the browser client only on first launch or when its inputs changed."""

import shutil
import subprocess
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "web"


def inputs():
    for name in ("index.html", "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts"):
        yield WEB / name
    for directory in ("src", "public"):
        yield from (p for p in (WEB / directory).rglob("*") if p.is_file())


def build():
    page = WEB / "dist" / "index.html"
    if page.exists() and all(p.stat().st_mtime_ns <= page.stat().st_mtime_ns for p in inputs()):
        return
    npm = shutil.which("npm.cmd" if sys.platform == "win32" else "npm")
    if not npm:
        raise SystemExit("Install Node.js 22.12+ with npm and reopen this terminal.")
    print("Preparing the web client. The first launch requires network access.", flush=True)
    subprocess.run([npm, "ci", "--no-audit", "--no-fund"], cwd=WEB, check=True)
    subprocess.run([npm, "run", "build"], cwd=WEB, check=True)


if __name__ == "__main__":
    build()
