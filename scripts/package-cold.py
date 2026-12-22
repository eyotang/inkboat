"""Probe an unchanged signed macOS package with a fresh home and OS-enforced isolation."""
from pathlib import Path
import os,subprocess as sp,sys,tempfile,json,time,hashlib
from struct import pack
root=Path(__file__).resolve().parents[1]
source=Path(sys.argv[1]).resolve()
label=sys.argv[2] if len(sys.argv)>2 else "cold"
assert label.isalnum()
with_wallpaper="--wallpaper" in sys.argv[3:]
base=Path(tempfile.mkdtemp(prefix="inkboat-cold-",dir="/private/tmp"))
target=base/"InkBoat.app"
sp.run(["ditto",source,target],check=True)
def sha(data):return hashlib.sha256(data).hexdigest()
def verify():
    for p in [source,target]:
        sp.run(["codesign","--verify","--strict","--deep",p],check=True)
    for f in source.rglob("*"):
        if f.is_file():assert f.read_bytes()==(target/f.relative_to(source)).read_bytes()
verify()
print("SIGNED AND BYTE-IDENTICAL",source,flush=True)
home=base/"home"
lib=home/"Library/Application Support/local.easywriting.nsh"
lib.mkdir(parents=True)
(home/"tmp").mkdir()
main=lib/"inkboat-library.json"
copy=lib/"inkboat-recovery.json"
def raw(body):
    data={"index":0,"books":[{"name":"隔离复核 · 海风","notes":"","index":0,"chapters":[{"title":"第1章 渡口","body":body,"history":[]}]}]}
    if with_wallpaper:
        data["preferences"]={"skin":"自定义背景","theme":"light","minutes":10,"copies":10,"daily":4000,"monthly":100000}
    return json.dumps(data,ensure_ascii=False).encode()

def padded_jpeg():
    # Valid COM segments pad the file to the picker limit without changing
    # any of the compressed image data. Keep the initial JFIF header.
    picture=(root/"assets/desk/bg7.jpg").read_bytes()
    assert picture[:2] == b"\xff\xd8"
    start=4+int.from_bytes(picture[4:6], "big")
    remaining=10*1024*1024-len(picture)
    chunks=[]
    while remaining:
        size=min(65537,remaining)
        if 0<remaining-size<4:size-=4
        chunks.append(b"\xff\xfe"+pack(">H",size-2)+b" "*(size-4))
        remaining-=size
    return picture[:start]+b"".join(chunks)+picture[start:]

wallpaper=lib/"custom-skin.bin"
if with_wallpaper:
    image=padded_jpeg()
    assert len(image)==10485760
    wallpaper.write_bytes(image)
    print("WALLPAPER",len(image),sha(image),flush=True)
a,b,c=map(raw,["旧稿甲","新稿乙","待核稿丙"])
main.write_bytes(b)
copy.write_bytes(a)
(lib/"storage.json").write_text(json.dumps({"library.v1":"@file","library.v1.backup":"@file","library.v1.intent":json.dumps({"next":sha(b),"copy":sha(a)})}))
guard=base/"guard"
guard.write_text(f'''(version 1)
(allow default)
(deny file-read* file-write* (subpath "{Path.home()}"))
(deny file-write* (require-all (require-not (subpath "{base}")) (require-not (subpath "/dev"))))
(deny network-outbound (remote ip "*:*"))
(deny signal (target others))
''')
env=dict(HOME=str(home),CFFIXED_USER_HOME=str(home),TMPDIR=str(home/"tmp")+"/",PATH="/usr/bin:/bin:/usr/sbin:/sbin",XDG_DATA_HOME=str(home/"data"))
code=(root/"scripts/native-mixed.py").read_text().split('(d/"window.swift").write_text("""')[1].split('""")')[0]
(base/"window.swift").write_text(code)
sp.run(["swiftc","window.swift","-o","win"],cwd=base,check=True)
for phase in ("repair","reopen","conflict"):
    if phase=="conflict":copy.write_bytes(c)
    p=sp.Popen(["sandbox-exec","-f",guard,target/"Contents/MacOS/InkBoat"],env=env,cwd=base,start_new_session=True)
    try:
        time.sleep(5 if with_wallpaper else 2.4)
        assert p.poll() is None
        window=sp.check_output([base/"win",str(p.pid)]).decode().strip()
        assert window.isdecimal()
        sp.run(["screencapture","-x","-o","-l",window,root/f"evidence/{label}-{phase}.png"],check=True)
        print("WINDOW",phase,window,"MAIN",sha(main.read_bytes()),"COPY",sha(copy.read_bytes()),flush=True)
        assert main.read_bytes()==b and copy.read_bytes()==(c if phase=="conflict" else b)
        if with_wallpaper:
            assert wallpaper.read_bytes()==image
    finally:
        if p.poll() is None:p.terminate()
        p.wait(timeout=6)
verify()
print("PASS unchanged package, isolated automatic repair, restart, conflict protected")
