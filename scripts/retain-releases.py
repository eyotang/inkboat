"""Keep the ten highest stable versions. Never remove Git tags."""
import json
import re
import subprocess
from pathlib import Path

ROOT = "repos/eyotang/inkboat/releases"


def read(endpoint, *options):
    return json.loads(subprocess.check_output(["gh", "api", ROOT + endpoint, *options]))


def candidates(releases, latest, build):
    stable = [r for r in releases if not r["draft"] and not r["prerelease"]
              and re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", r["tag_name"])]
    stable.sort(key=lambda r: tuple(map(int, r["tag_name"][1:].split("."))), reverse=True)
    if len(stable) <= 10:
        return []
    if stable[0]["id"] != latest["id"]:
        raise RuntimeError("Latest is not the highest version")
    for release in stable[10:]:
        if release["tag_name"] in build:
            raise RuntimeError("Rotate the pinned macOS runtime before removing " + release["tag_name"])
    return stable[10:]


if __name__ == "__main__":
    pages = read("?per_page=100", "--paginate", "--slurp")
    build = Path(".github/workflows/native-build.yml").read_text()
    for old in candidates([r for page in pages for r in page], read("/latest"), build):
        endpoint = "/" + str(old["id"])
        current = read(endpoint)
        if (current["draft"] or current["prerelease"] or current["tag_name"] != old["tag_name"]
                or read("/latest")["id"] == old["id"]):
            raise RuntimeError("Release changed during cleanup")
        print("Removing release only:", old["tag_name"], flush=True)
        subprocess.run(["gh", "api", "-X", "DELETE", ROOT + endpoint], check=True)
