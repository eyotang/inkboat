"""Capture directory or ranking reviews in a temporary, offline NSH guest on macOS.

python3 scripts/native-requests.py directory  -> .tools/directory-preview/
python3 scripts/native-requests.py rankings   -> .tools/ranking-preview/
"""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".tools"
WINDOW_QUERY = """
import CoreGraphics
import Foundation
let pid = Int(CommandLine.arguments[1])!
let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], 0) as! [[String:Any]]
for w in windows where w[kCGWindowOwnerPID as String] as? Int == pid && w[kCGWindowLayer as String] as? Int == 0 {
    let b = w[kCGWindowBounds as String] as! [String:Any]
    if (b["Width"] as? Double ?? 0) > 400 {
        print(w[kCGWindowNumber as String]!)
        break
    }
}
"""

# Wait for the host's acknowledgement before advancing. A slow screen capture
# must never label the next view as the previous one.
PROBE = """
    const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
    async function capture(name:string, valid:()=>boolean, delay=700) {
      await sleep(delay);
      if (!valid()) throw Error("Unexpected guest state for "+name);
      const path = disk.dataDir+"/preview-"+name;
      await writeFile(path,"ready");
      for(let i=0; i<200; i++){
        if(await readFile(path)==="captured") return;
        await sleep(60);
      }
      throw Error("No capture acknowledgement for "+name);
    }
    try {
      /* SCENARIO */
    } catch (e) {
      console.log("Preview failed",String(e));
    } finally {
      Application.quit();
    }
"""

DIRECTORY = r"""
    edit(() => {
      b().name="归墟之上";
      b().profile={platform:"起点中文网",audience:"male",tags:["系统","腹黑"],perspective:"第三人称",
        category:"都市高武",intro:"旧日文明沉入废土，一名年轻巡夜人在遗迹中听见了来自百年前的呼救声。",created:Date.now(),updated:Date.now()};
      c().title="第1章　灯火";
      write(c(),"暮色把海港染成了深蓝，灯塔在雾中亮了起来。\n\n江行抬起头，仔细听着电台里的沙沙声。\n\n远处传来一声汽笛。");
      c().created=new Date(2026,11,20,19,30).getTime();
      c().prosePlan={summary:"雾中传来一段熟悉的呼救声，江行决定循着电台信号寻找失踪的父亲。",detail:"",expanded:false,
        planMeta:{source:"agent",beats:["江行值夜，在灯塔收到百年前的呼救信号。","汽笛声里响起父亲的名字。"],characters:["江行","江远舟"]}};
      data().preferences.theme="light";
    });
    const nav=app.navigation, info=app.order.info;
    nav.enter();
    await capture("writing",()=>!nav.shelf()&&!!testMenu);
    testMenu.add();
    if(!nav.wide()) {
      nav.drawer.set(true);
      testMenu.begin(b().index);
    }
    await capture("rename",()=>testMenu.target()===c() && b().chapters.length===2);
    testMenu.finish();
    testMenu.show("chapter",0,{x:119,y:258});
    await capture("menu",()=>testMenu.menu()?.kind==="chapter");
    testMenu.act(entry=>info.show(entry.item));
    await capture("chapter",()=>info.open()&&!!info.beats()&&!!info.characters());
    info.close();
    testMenu.create();
    await capture("info",()=>info.open()&&!info.target());
    info.close();
    testMenu.show("sort",0,{x:248,y:194});
    await capture("sort",()=>testMenu.menu()?.kind==="sort");
"""

RANK_DATA = r"""
    const snapshots={
      "rank-fanqie-1_2_1014.json":JSON.stringify([{day:"2026-09-10",rows:[
        {id:"1001",title:"灯塔值夜人",intro:"暴雨冲断城墙，江行在废墟下收到一封百年前的委任状。",value:"12.6万在读",category:"都市高武",author:"苏城"},
        {id:"1002",title:"云上长街",intro:"城中每个人都有一片影子，唯独少年脚下是两道月光。",value:"9.3万在读",category:"都市高武",author:"青藤"}
      ]}]),
      "rank-fanqie-1_1_1014.json":JSON.stringify([{day:"2026-09-09",rows:[
        {id:"1003",title:"明日巡夜",intro:"每天凌晨三点，陌生电台会播报一场尚未发生的灾难。",value:"8.7万在读",category:"都市高武",author:"云深"}
      ]}])
    };
    disk.rankFiles=async()=>Object.keys(snapshots).map(name=>({name,size:1,time:1}));
    disk.readText=async (path:string)=>snapshots[path.slice(path.lastIndexOf("/")+1) as keyof typeof snapshots]??await readFile(path);
"""
RANK_CHAT = """
    toolChat:async()=>({inputTokens:0,outputTokens:0,call:{id:"rank1",name:"read_rankings",
      args:{mode:"overview",queries:["reading","new"].map(rankType=>({platform:"fanqie",audience:"male",category:"都市高武",rankType}))}}}),
"""
RANKINGS = """
    app.assistant.model.set("本地示例模型");
    launch(app,"Agent 写作",true);
    app.studio.question.set("对比番茄男频都市高武阅读榜与新书榜，看看这些小说如何铺设开场悬念。");
    app.studio.previewTools(false);
    await app.studio.agent.confirm();
    const review=app.studio.agent.preview()?.ranking?.review;
    if (!review) throw Error(app.studio.message());
    await capture("confirmation",()=>review.phase()==="choice",1300);
    await review.run(false);
    await capture("evidence",()=>review.phase()==="result");
"""


def replace_once(source, marker, replacement):
    if source.count(marker) != 1:
        raise RuntimeError(f"Expected a single harness marker {marker!r}")
    return source.replace(marker, replacement)


def prepare_guest(folder, mode):
    for file in ROOT.glob("*.ts"):
        shutil.copy(file, folder)
    for name in ("assets", "vendor", "src"):
        shutil.copytree(ROOT / name, folder / name)

    config = json.loads((ROOT / "nsh.json").read_text())
    config["id"] = "local.inkboat.preview" + str(time.time_ns())
    config["capabilities"] = {
        "application": True, "windows": True, "audio": True,
        "network": {"hosts": []},
        "fs": {"read": ["${dataDir}"], "write": ["${dataDir}"]},
    }
    (folder / "nsh.json").write_text(json.dumps(config))
    source = (ROOT / "tests/NativeHarness.tsx").read_text().replace("../src/", "./src/")
    services = """
    runLocal:async()=>{throw Error("Offline")}, streamLocal:async()=>{throw Error("Offline")},
    qimao:async()=>{throw Error("Offline")},
"""
    if mode == "directory":
        width, height = int(os.environ.get("INKBOAT_PREVIEW_WIDTH", "1216")), 780
        if not 540 <= width <= 1440:
            raise ValueError("INKBOAT_PREVIEW_WIDTH must be between 540 and 1440")
        # Expose only the directory controller in the temporary source copy.
        sidebar = folder / "src/workspace/Directory.tsx"
        text, count = re.subn(
            r"const m\s*=\s*createWritingDirectory\(app\);",
            r"\g<0> testMenu=m;", sidebar.read_text(),
        )
        if count != 1:
            raise RuntimeError("Directory controller not found")
        sidebar.write_text("export let testMenu:ReturnType<typeof createWritingDirectory>;\n" + text)
        source = 'import {testMenu} from "./src/workspace/Directory";\n' + source
        scenario, output = DIRECTORY, TOOLS / "directory-preview"
    else:
        width, height = 1280, 940
        source = 'import {launch} from "./src/state/commands";\n' + source
        source = replace_once(source, "/* SETUP */", RANK_DATA)
        services += RANK_CHAT
        scenario, output = RANKINGS, TOOLS / "ranking-preview"

    source = replace_once(source, "    runLocal,\n    streamLocal,\n    qimao,", services)
    source = replace_once(source, '<Window id="main">',
                          '<Window id="main" defaultSize={{width:%s,height:%s}}>' % (width, height))
    source = replace_once(source, "/* PROBE */", PROBE.replace("/* SCENARIO */", scenario))
    (folder / "App.tsx").write_text(source)
    (folder / "window.swift").write_text(WINDOW_QUERY)
    subprocess.run(["swiftc", "window.swift", "-o", "win"], cwd=folder, check=True)
    return output, re.findall(r'capture\("([a-z]+)"', scenario)


def guest_window(folder, guest):
    children = subprocess.check_output(["pgrep", "-P", str(guest.pid)], text=True).split()
    if len(children) != 1 or os.getpgid(int(children[0])) != guest.pid:
        raise RuntimeError("Cannot uniquely identify the isolated guest")
    window = subprocess.check_output([folder / "win", children[0]], text=True).strip()
    if not window.isdecimal():
        raise RuntimeError("Missing guest window")
    return window


def capture_pages(folder, output, pages):
    if not pages or len(set(pages)) != len(pages):
        raise RuntimeError("Invalid capture list")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    guest = subprocess.Popen(
        [TOOLS / "nsh/bin/nsh", "run", "--port", port], cwd=folder,
        env={**os.environ, "HOME": str(folder), "CFFIXED_USER_HOME": str(folder)},
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True,
    )
    try:
        for page in pages:
            deadline = time.monotonic() + 20
            while True:
                marker = next((folder / "Library").rglob("preview-" + page), None)
                if marker and marker.read_text() == "ready":
                    break
                if guest.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError("Guest did not reach " + page)
                time.sleep(.075)
            window = guest_window(folder, guest)
            subprocess.run(["screencapture", "-x", "-o", "-l", window, folder / (page + ".png")],
                           check=True, timeout=10)
            marker.write_text("captured")
            print(page, window, flush=True)
        guest.wait(timeout=10)
    finally:
        if guest.poll() is None and os.getpgid(guest.pid) == guest.pid:
            os.killpg(guest.pid, signal.SIGTERM)
        print(guest.communicate(timeout=10)[0], flush=True)

    if guest.returncode:
        raise RuntimeError(f"Guest exited with status {guest.returncode}")
    output.mkdir(exist_ok=True)
    for page in pages:
        (folder / (page + ".png")).replace(output / (page + ".png"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("directory", "rankings"))
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="native-" + args.mode + "-", dir=TOOLS) as directory:
        folder = Path(directory)
        output, pages = prepare_guest(folder, args.mode)
        capture_pages(folder, output, pages)
        print(f"Saved {len(pages)} screenshots to {output}")


if __name__ == "__main__":
    main()
