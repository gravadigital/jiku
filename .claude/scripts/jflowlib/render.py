"""Render an HTML page of a design package to a full-page PNG, with a headless Chromium driven over
the DevTools pipe (standard library only). Used by `visual-pairs` when a reference is HTML.

The browser is, in order: $JFLOW_CHROME, the newest Chromium that Playwright installed
($PLAYWRIGHT_BROWSERS_PATH, ~/.cache/ms-playwright, ~/Library/Caches/ms-playwright), and a Chrome or
Chromium on the PATH or in /Applications."""

import base64
import glob
import json
import os
import re
import select
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

HEIGHT = 900        # viewport height; the screenshot is the whole page
TIMEOUT = 60        # seconds for the whole render

PATH_NAMES = ("chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "chrome",
              "chrome-headless-shell")
APPS = ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium")
PLAYWRIGHT = ("chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell",
              "chromium-*/chrome-linux*/chrome",
              "chromium-*/chrome-mac*/Chromium.app/Contents/MacOS/Chromium",
              "chromium-*/chrome-mac*/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")


class RenderError(Exception):
    pass


def _version(path):
    m = re.search(r"-(\d+)/", path)
    return int(m.group(1)) if m else 0


def find_chrome():
    """The path of a Chromium to render with, or None."""
    env = os.environ.get("JFLOW_CHROME")
    if env:
        return env if Path(env).is_file() else None
    roots = [os.environ.get("PLAYWRIGHT_BROWSERS_PATH"), "~/.cache/ms-playwright",
             "~/Library/Caches/ms-playwright"]
    for pattern in PLAYWRIGHT:      # the headless shell first: it is made for this
        found = []
        for root in filter(None, roots):
            found += glob.glob(str(Path(root).expanduser() / pattern))
        found = [p for p in found if os.access(p, os.X_OK)]
        if found:
            return max(found, key=_version)
    for name in PATH_NAMES:
        p = shutil.which(name)
        if p:
            return p
    return next((p for p in APPS if os.access(p, os.X_OK)), None)


class _Pipe:
    """The DevTools protocol over --remote-debugging-pipe: the browser reads fd 3 and writes fd 4,
    one JSON message per NUL-terminated chunk."""

    def __init__(self, proc, wfd, rfd, deadline):
        self.proc, self.wfd, self.rfd, self.deadline = proc, wfd, rfd, deadline
        self.buf, self.next_id = b"", 0

    def _message(self):
        while b"\0" not in self.buf:
            left = self.deadline - time.monotonic()
            if left <= 0:
                raise RenderError(f"the browser did not answer in {TIMEOUT} s")
            if not select.select([self.rfd], [], [], left)[0]:
                continue
            chunk = os.read(self.rfd, 1 << 20)
            if not chunk:
                raise RenderError("the browser closed the connection")
            self.buf += chunk
        raw, self.buf = self.buf.split(b"\0", 1)
        return json.loads(raw)

    def send(self, method, params=None, session=None):
        self.next_id += 1
        msg = {"id": self.next_id, "method": method, "params": params or {}}
        if session:
            msg["sessionId"] = session
        os.write(self.wfd, json.dumps(msg).encode() + b"\0")
        while True:
            m = self._message()
            if m.get("id") == self.next_id:
                if "error" in m:
                    raise RenderError(f"{method}: {m['error'].get('message')}")
                return m.get("result", {})

    def wait_event(self, method, session):
        while True:
            m = self._message()
            if m.get("method") == method and m.get("sessionId") == session:
                return m.get("params", {})


SETTLE = """document.fonts.ready
  .then(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 300))))
  .then(() => Math.ceil(Math.max(document.documentElement.scrollHeight,
                                 document.body ? document.body.scrollHeight : 0)))"""


def render_html(html, out, width, chrome=None):
    """Render `html` at `width` CSS pixels (device scale 1), the whole page, into the PNG `out`."""
    chrome = chrome or find_chrome()
    if not chrome:
        raise RenderError("no Chromium found")
    to_browser_r, to_browser_w = os.pipe()
    from_browser_r, from_browser_w = os.pipe()

    def child_fds():
        os.dup2(to_browser_r, 3)
        os.dup2(from_browser_w, 4)

    profile = tempfile.mkdtemp(prefix="jflow-chrome-")
    args = [chrome, "--headless", "--remote-debugging-pipe", f"--user-data-dir={profile}",
            "--disable-gpu", "--hide-scrollbars", "--mute-audio", "--no-first-run",
            "--no-default-browser-check", "--allow-file-access-from-files", "about:blank"]
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        args.insert(1, "--no-sandbox")
    try:
        proc = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, preexec_fn=child_fds,
                                pass_fds=(3, 4, to_browser_r, from_browser_w))  # kept after preexec_fn
    except OSError as e:
        shutil.rmtree(profile, ignore_errors=True)
        raise RenderError(f"could not start {chrome}: {e}")
    os.close(to_browser_r)
    os.close(from_browser_w)
    cdp = _Pipe(proc, to_browser_w, from_browser_r, time.monotonic() + TIMEOUT)
    try:
        target = cdp.send("Target.createTarget", {"url": "about:blank"})["targetId"]
        s = cdp.send("Target.attachToTarget", {"targetId": target, "flatten": True})["sessionId"]
        cdp.send("Emulation.setDeviceMetricsOverride",
                 {"width": width, "height": HEIGHT, "deviceScaleFactor": 1, "mobile": False}, s)
        cdp.send("Page.enable", session=s)
        cdp.send("Page.navigate", {"url": Path(html).resolve().as_uri()}, s)
        cdp.wait_event("Page.loadEventFired", s)
        r = cdp.send("Runtime.evaluate", {"expression": SETTLE, "awaitPromise": True,
                                          "returnByValue": True}, s)
        height = max(HEIGHT, int(r.get("result", {}).get("value") or HEIGHT))
        shot = cdp.send("Page.captureScreenshot",
                        {"format": "png", "captureBeyondViewport": True,
                         "clip": {"x": 0, "y": 0, "width": width, "height": height, "scale": 1}}, s)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(base64.b64decode(shot["data"]))
        try:
            cdp.send("Browser.close")
        except RenderError:
            pass
    finally:
        for fd in (to_browser_w, from_browser_r):
            try:
                os.close(fd)
            except OSError:
                pass
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
        shutil.rmtree(profile, ignore_errors=True)
    return out
