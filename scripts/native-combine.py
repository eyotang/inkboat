"""Real NSH file I/O, synthetic independently constructed ZIPs, injected picker and actions."""
from pathlib import Path
setup=Path(__file__).with_name("native-zip.py").read_text().split("for phase in range(3):")[0]
exec(compile(setup,"native-zip-setup","exec"))
import io
def variant(body,binary,conflict=False):
    f=files.copy()
    book=json.loads(f["library.json"])
    book["books"][0]["title"]=body
    f["library.json"]=raw(book)
    writing=json.loads(f["writing.json"])
    ch=writing["chapters"][0]
    ch["textContent"]=body
    ch["contentJson"]["content"][0]["content"][0]["text"]=body[0]
    ch["contentJson"]["content"][0]["content"][1]["text"]=body[1]
    f["writing.json"]=raw(writing)
    f["idb-blobs/reference/0"]=binary
    if conflict:f["local-storage.json"]=raw({"ew-test":"other"})
    meta=json.loads(f.pop("manifest.json"))
    meta["checksums"]={k:sha(v) for k,v in f.items()}
    f["manifest.json"]=raw(meta)
    out=io.BytesIO()
    with zipfile.ZipFile(out,"w",compression=zipfile.ZIP_DEFLATED) as z:
        for k,v in f.items():z.writestr(k,v)
    return out.getvalue()
second=variant("山雨",b"second\x00blob")
other=variant("云霞",b"third",True)
packages=[source,second]
before=None
for phase in ("first","second","restore","restart","conflict"):
    chosen={"first":0,"second":1,"restore":2,"restart":2,"conflict":3}[phase]
    code=src.replace(str(list(source)),str(list(packages[chosen])))
    probe="""
    const phase="PHASE";
    if(phase!=="restart"){
      await stageZip();console.log("PREVIEW",zipMessage());
      if(phase==="first"||phase==="restore"){await restoreZip(true);await restoreZip(true)}
      else await restoreZip(false);
    }
    if(phase==="second"||phase==="conflict"){
      const before=JSON.stringify(data());
      await saveZip(true);
      console.log("CONFIRM",zipMessage());
      await saveZip(true);
      console.log("EXPORT",zipMessage(),before===JSON.stringify(data()),before===await readFile(mainPath));
    }
    console.log("END",phase,status(),data().books.map(x=>x.chapters[0].body).join(","),JSON.stringify(data())===await readCopy());
    Application.quit();
    """.replace("PHASE",phase)
    (d/"App.tsx").write_text(code.replace("/* PROBE */",probe))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0));port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=22,check=True)
    log=result.stdout+result.stderr
    print(log,flush=True)
    titles={"first":"海风","conflict":"海风,山雨,云霞"}.get(phase,"海风,山雨")
    assert "END "+phase+" 已保存 "+titles+" true" in log
    outputs=list(d.glob("Library/**/inkboat-*.zip"))
    if phase=="first":
        assert not outputs
        continue
    assert len(outputs)==1
    if phase=="second":
        assert "CONFIRM 将合并" in log and "EXPORT 已导出 2 部作品" in log and "true true" in log
        combined=outputs[0].read_bytes()
        packages.extend([combined,other])
        with zipfile.ZipFile(outputs[0]) as z:
            meta=json.loads(z.read("manifest.json"))
            assert all(sha(z.read(k))==v for k,v in meta["checksums"].items())
            assert meta["counts"]["idb"]=={"reference":2}
            assert meta["counts"]["fonts"]==1
            assert z.read("prompts/合成.md")==files["prompts/合成.md"]
            assert z.read("fonts/font1")==files["fonts/font1"]
            assert json.loads(z.read("local-storage.json"))==json.loads(files["local-storage.json"])
            books=json.loads(z.read("library.json"))
            drafts=json.loads(z.read("writing.json"))
            refs=json.loads(z.read("idb/reference.json"))["records"]
            assert len({r["id"] for r in drafts["versions"]})==2
            for i,book in enumerate(books["books"]):
                bid=str(book["id"])
                assert [v["title"] for v in books["volumes"] if str(v["bookId"])==bid]==["空卷","主卷"]
                ch=next(x for x in drafts["chapters"] if str(x["bookId"])==bid)
                assert ch["textContent"]==["海风","山雨"][i]
                assert [x["marks"][0]["type"] for x in ch["contentJson"]["content"][0]["content"]]==["bold","italic"]
                ref=next(r for r in refs if str(r["key"])==bid)
                assert z.read(ref["value"]["file"]["entry"])==[files["idb-blobs/reference/0"],b"second\x00blob"][i]
            print("VERIFIED",sha(combined),"two books, empty volumes, marks, histories, references, binary, settings, checksums")
    if phase=="conflict":
        assert "EXPORT 跨批导出失败" in log and "true true" in log
    assert outputs[0].read_bytes()==combined
    if phase=="restart":assert next(d.glob("Library/**/inkboat-library.json")).read_bytes()==before
    if phase=="restore":before=next(d.glob("Library/**/inkboat-library.json")).read_bytes()
for content in packages:
    assert next(d.glob("Library/**/source-"+sha(content)+".zip")).read_bytes()==content
print("PASS original bytes retained, restart identical, conflicting settings refused without mutation")
