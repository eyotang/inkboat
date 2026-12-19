"""Prepare an isolated byte-identical production package and synthetic interactive data."""
from pathlib import Path
import sys
scenario=sys.argv.pop(2)
assert scenario in ("wrap","dark","light")
setup=Path(__file__).with_name("package-cold.py").read_text().split("for phase in (")[0]
exec(compile(setup,"package-window","exec"))
doc=json.loads(raw("独立正文23"))
owner=doc["books"][0]
owner.update(name="隔离起点",localBookId=23)
if scenario=="wrap":
    other=json.loads(raw("海潮正文74"))["books"][0]
    other.update(name="海潮独立",localBookId=74)
    doc["books"].append(other)
else:
    owner["name"]="隔离长历史"+scenario
    owner["runs"]=[dict(task="续写",model=f"模型{i:02}",output=f"历史记录{i:02}",time=1700000000000-i*1000,inputTokens=1,outputTokens=1,applied=False) for i in range(30)]
    doc["preferences"]=dict(theme=scenario,minutes=10,copies=12,daily=2000,monthly=60000)
main.write_text(json.dumps(doc,ensure_ascii=False))
copy.write_bytes(main.read_bytes())
(lib/"storage.json").write_text(json.dumps({"library.v1":"@file","library.v1.backup":"@file"}))
(base/"measure.swift").write_text("""
import CoreGraphics
import Foundation
let pid=Int(CommandLine.arguments[1])!
let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],0) as! [[String:Any]]
for w in windows where w[kCGWindowOwnerPID as String] as? Int == pid && w[kCGWindowLayer as String] as? Int == 0 {
 let b=w[kCGWindowBounds as String] as! [String:Any]
 if let x=b["Width"] as? Double, let y=b["Height"] as? Double, x>400 {print(w[kCGWindowNumber as String]!,Int(x),Int(y));break}
}
""")
sp.run(["swiftc","measure.swift","-o","measure"],cwd=base,check=True)
(base/"environment.json").write_text(json.dumps(env))
print("READY",base,scenario,sha(main.read_bytes()))
