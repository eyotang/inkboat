"""Loopback HTTP double. Bind only an unused port. No diffusion model or outbound requests."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler
from socketserver import TCPServer
import threading
setup=Path(__file__).with_name("native-zip.py").read_text().split("def raw(v)")[0]
exec(compile(setup,"cover-setup","exec"))
config["capabilities"]["network"]={"hosts":["127.0.0.1:7860"],"http":[{"host":"127.0.0.1","port":7860}]}
(d/"nsh.json").write_text(json.dumps(config))
shutil.copytree(root/"src",d/"src")
src='import {generateCover} from "./src/services/cover";'+(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/").replace("    runLocal,","    cover:generateCover,runLocal,")
src=src.replace("cover:generateCover,runLocal,", '''cover:generateCover,runLocal,
    toolChat:async(_model,_input,steps)=>({inputTokens:1,outputTokens:1,call:steps.length?
      {id:"make",name:"make_cover",args:{summary:"雾中的灯塔",prompt:"旧港灯塔",style:"水墨",negativePrompt:"水印"}}:
      {id:"read",name:"read_book",args:{view:"info"}}}),
''')
seen=[]
png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
class Fixture(BaseHTTPRequestHandler):
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert self.path=="/sdapi/v1/txt2img"
        expected = {"prompt":"合成海景","width":512,"height":768} if len(seen)<2 else {"prompt":"旧港灯塔，水墨风格","width":768,"height":1024,"negative_prompt":"水印"}
        assert data==dict(**expected,batch_size=1,n_iter=1,do_not_save_samples=True,do_not_save_grid=True)
        seen.append(data)
        self.send_response(200);self.send_header("Content-Type","application/json");self.end_headers()
        self.wfile.write(json.dumps(dict(images=[png if len(seen)!=2 else "broken"])).encode())
with TCPServer(("127.0.0.1",7860),Fixture) as http:
    threading.Thread(target=http.serve_forever,daemon=True).start()
    for phase in range(2):
        probe='''
        const m=app.cover
        if(PHASE===0){
          edit(()=>write(c(),"合成正文不可外发"))
          m.toggle();m.update("合成海景")
          await m.generate()
          console.log("PREVIEW",!!m.preview(),b().coverOverride===null,m.message())
          m.apply()
          await m.generate()
          console.log("INVALID",m.message())
          edit(()=>{b().coverOverride=null})
          app.assistant.model.set("fixture")
          app.studio.question.set("用海港画一张封面")
          app.studio.previewTools(false)
          const agent=app.studio.agent
          await agent.confirm()
          await agent.confirm()
          const review=agent.preview()?.cover
          console.log("BRIEF",review?.brief.summary)
          if(review){
            await review.start()
            console.log("COVER",!!review.image(),b().coverOverride===null,review.error())
            agent.acceptCover()
            console.log("ADOPT",b().coverOverride===review.image(),b().runs[0]?.pi===undefined,app.studio.message())
          }
        }
        await repo.drain()
        console.log("FINAL",PHASE,b().coverOverride,c().body)
        setTimeout(()=>Application.quit(),500)
        '''.replace("PHASE",str(phase))
        (d/"App.tsx").write_text(src.replace("/* PROBE */",probe))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            port=str(sock.getsockname()[1])
        result=subprocess.run([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d)},capture_output=True,text=True,timeout=20)
        log=result.stdout+result.stderr
        print(log,flush=True)
        if phase==0:
            assert "PREVIEW true true" in log and "INVALID 生成失败" in log
            assert "BRIEF 雾中的灯塔" in log and "COVER true true" in log and "ADOPT true true 已应用至本书" in log
        assert "FINAL "+str(phase)+" data:image/png;base64,"+png+" 合成正文不可外发" in log
    assert len(seen)==3
    http.shutdown()
print("PASS")
