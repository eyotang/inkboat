"""Record the isolated NSH challenge preview, including its moving frames."""
import os
from pathlib import Path
import subprocess as sp
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".tools/challenge-preview"
QUERY = """import CoreGraphics
import Foundation
let pids = Set(CommandLine.arguments.dropFirst().compactMap { Int($0) })
let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], 0) as! [[String:Any]]
for window in windows {
    guard let pid = window[kCGWindowOwnerPID as String] as? Int,
          pids.contains(pid), window[kCGWindowLayer as String] as? Int == 0,
          let id = window[kCGWindowNumber as String] as? Int,
          let bounds = window[kCGWindowBounds as String] as? [String:Any],
          let width = bounds["Width"] as? Double, width == 1512,
          let height = bounds["Height"] as? Double, (875..<930).contains(height)
    else { continue }
    print(pid, id, Int(height))
}
"""


def preview_window(query, group):
    """Only the one matching window owned by the fresh test process group."""
    rows = sp.check_output(["ps", "-axo", "pid=,pgid="], text=True).splitlines()
    pids = [pid for pid, pgid in map(str.split, rows) if int(pgid) == group]
    matches = sp.check_output([query, *pids], text=True).splitlines()
    if len(matches) == 1:
        return tuple(map(int, matches[0].split()))


def capture(host, window, destination):
    owner, number, _ = window
    if host.poll() is not None or os.getpgid(owner) != host.pid:
        raise RuntimeError("NSH preview window closed")
    sp.run(["screencapture", "-x", "-o", "-l", str(number), destination], check=True)


def publish(source, title):
    # Match native-preview.mjs, then exclude the system title bar. sips
    # treats an exact zero offset as an omitted argument on some releases.
    def scale(*args):
        sp.run(["sips", *args], check=True, stdout=sp.DEVNULL)

    result = source.with_name("live-" + source.name)
    scale("-Z", "1512", source, "--out", result)
    if title:
        scale("-c", "875", "1512", "--cropOffset", str(title), "0.001", result)
    if result.read_bytes()[16:24] != (1512).to_bytes(4, "big") + (875).to_bytes(4, "big"):
        raise RuntimeError("Unexpected test window size")
    result.replace(OUT / result.name)


def record(tmp):
    query = tmp / "query"
    query.with_suffix(".swift").write_text(QUERY)
    sp.run(["swiftc", query.with_suffix(".swift"), "-o", query], check=True)
    window = None
    with sp.Popen(
        ["node", "scripts/native-challenge.mjs"], cwd=ROOT,
        stdout=sp.PIPE, stderr=sp.STDOUT, text=True, bufsize=1, start_new_session=True,
    ) as host:
        for line in host.stdout:
            print(line, end="", flush=True)
            if not window and line.startswith(("captured 10 ", "captured count3 ")):
                window = preview_window(query, host.pid)
            if not window or not line.startswith("request burst "):
                continue
            start = time.monotonic()
            for name, offset in (("burst", 0.01), ("sparks", 0.20), ("typing", 1.08)):
                time.sleep(max(0, start + offset - time.monotonic()))
                print("capture", name, round((time.monotonic() - start) * 1000), flush=True)
                capture(host, window, tmp / (name + ".png"))
    if host.returncode or not window:
        raise RuntimeError("Could not capture a unique NSH preview")
    for name in ("burst", "typing", "sparks"):
        publish(tmp / (name + ".png"), window[2] - 875)
    print("PASS native window animation")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="frames-", dir=OUT) as folder:
        record(Path(folder))
