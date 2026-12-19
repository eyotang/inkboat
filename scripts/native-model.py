"""Loopback-only protocol fixture. Refuse to contact any existing service."""
from http.server import BaseHTTPRequestHandler
from socketserver import TCPServer as HTTPServer
import pathlib,tempfile,shutil,os,subprocess,time,json,socket,threading
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="model-",dir=root/".tools"))
seen=[]
class Fixture(BaseHTTPRequestHandler):
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert self.path=="/api/generate" and data["model"]=="fixture" and data["prompt"].endswith("合成构思")
        seen.append(self.path)
        self.send_response(200)
        self.send_header("Content-Type","application/x-ndjson" if data["stream"] else "application/json")
        self.end_headers()
        if data["stream"]:
            for text,done in [("初",False),("晴",True)]:
                self.wfile.write((json.dumps({"response":text,"done":done,"eval_count":2},ensure_ascii=False)+"\n").encode())
                self.wfile.flush()
                if not done:time.sleep(0.45)
            return
        self.wfile.write(json.dumps({"done":True,"response":"合成书\n序幕\n终章" if len(seen)==1 else "结果甲", "eval_count":3,"prompt_eval_count":9}).encode())
with HTTPServer(("127.0.0.1",11434),Fixture) as http:
    threading.Thread(target=http.serve_forever,daemon=True).start()
    for f in ("library.ts","tools.ts","calendar.ts","legacy.ts","online.ts","workflow.ts","archive.ts"):
        shutil.copy(root/f,d)
    shutil.copytree(root/"assets",d/"assets");shutil.copytree(root/"vendor",d/"vendor")
    config=json.loads((root/"nsh.json").read_text())
    config["id"]="local.inkboat.model"+str(time.time_ns())
    config["capabilities"]["application"]=True
    config["capabilities"]["network"]["hosts"].remove("www.qimao.com")
    (d/"nsh.json").write_text(json.dumps(config))
    shutil.copytree(root/"src",d/"src")
    src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
    src=src.replace('/* PROBE */','''/* PROBE */
    model.set("fixture");idea.set("合成构思");await generate();adopt();idea.set("合成构思");
    for(const task of ["正文","设定","润色","扩写","纠错","取名","简介","拆解","自定义"]){
      await generate(task);
      if(task==="正文"){acceptText(false);acceptText(false);}
      if(task==="设定")acceptText(true);
      review(null);
    }
    console.log("TASKS",b().runs.length,c().body,b().notes,grid().ai);
    const suggestion=app.suggestion;
    const before=c().body;
    const promise=suggestion.generate();
    await new Promise(r=>setTimeout(r,210));
    console.log("PARTIAL",suggestion.text(),before===c().body);
    await promise;
    console.log("COMPLETE",suggestion.text(),suggestion.valid(),before===c().body);
    suggestion.accept();suggestion.accept();
    await repo.drain();
    console.log("ACCEPT",c().body.endsWith("初晴"),b().runs.length,grid().ai);
    setTimeout(()=>{console.log("MODEL",b().name,b().chapters.map(c=>c.title).join(","),status());Application.quit();},700);''')
    (d/"App.tsx").write_text(src)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=str(sock.getsockname()[1])
    result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=15)
    print(result.stdout,result.stderr)
    assert "PARTIAL 初 true" in result.stdout+result.stderr and "COMPLETE 初晴 true true" in result.stdout+result.stderr and "ACCEPT true 10 5" in result.stdout+result.stderr
    assert seen==["/api/generate"]*11 and "TASKS 9 结果甲 结果甲 3" in result.stdout+result.stderr and "MODEL 合成书 序幕,终章 已保存" in result.stdout+result.stderr
    http.shutdown()
