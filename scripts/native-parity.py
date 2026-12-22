"""Preview NSH pages with an isolated app id, local fixture, and no network capability."""
import pathlib,tempfile,shutil,os,subprocess,time,json,socket,sys
root=pathlib.Path(__file__).resolve().parent.parent
d=pathlib.Path(tempfile.mkdtemp(prefix="nsh-213-",dir=root/".tools"))
for f in root.glob("*.ts"):shutil.copy(f,d)
for folder in ("assets","vendor"):shutil.copytree(root/folder,d/folder)
config=json.loads((root/"nsh.json").read_text())
config["id"]="local.inkboat.pages"+str(time.time_ns())
config["capabilities"].update(application=True,network={"hosts":[]})
for key in ["clipboard","openUrl","process"]:
    config["capabilities"].pop(key,None)
(d/"nsh.json").write_text(json.dumps(config))
shutil.copytree(root/"src",d/"src")
src=(root/"tests/NativeHarness.tsx").read_text().replace("../src/","./src/")
(d/"window.swift").write_text("""
import CoreGraphics
import Foundation
let pid=Int(CommandLine.arguments[1])!
let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],0) as! [[String:Any]]
for w in windows where w[kCGWindowOwnerPID as String] as? Int == pid && w[kCGWindowLayer as String] as? Int == 0 {
 let b=w[kCGWindowBounds as String] as! [String:Any]
 if (b["Width"] as? Double ?? 0)>400 {print(w[kCGWindowNumber as String]!); break}
}
""")
subprocess.run(["swiftc","window.swift","-o","win"],cwd=d,check=True)
width = int(os.environ.get("INKBOAT_PREVIEW_WIDTH","1216"))
assert 540 <= width <= 1440
out = root / ".tools" / ("goal-preview" + ("" if width == 1216 else "-" + str(width)))
out.mkdir(exist_ok=True)
fixture = """
  edit(() => {
    b().name="归墟之上";
    b().profile={platform:"起点中文网",audience:"male",tags:["系统","腹黑"],perspective:"第三人称",
      category:"都市高武",intro:"旧日文明沉入废土，一名年轻巡夜人在遗迹中听见了来自百年前的呼救声。",created:Date.now(),updated:Date.now()};
    c().title="第1章　灯火";
    write(c(),"暮色把海港染成了深蓝，灯塔在雾中亮了起来。\\n\\n江行抬起头，仔细听着电台里的沙沙声。\\n\\n远处传来一声汽笛。");
    data().preferences.theme="light";
  });
"""
fresh = os.environ.get("INKBOAT_PREVIEW_FRESH") == "1"
if fresh:
    # Same synthetic title, profile and untouched first chapter as the local Vue preview.
    fixture = fixture[:fixture.index('    c().title=')] + fixture[fixture.index('    data().preferences.theme='):]
pages = [
    ("empty", 'app.appearance.selectTheme("new")'),
    ("books-empty", "我的作品"),
    ("create", 'launch(app,"我的作品",true);app.catalog.startBook()'),
    ("home", 'launch(app,"首页",true)'),
    ("theme", 'showPicker("theme")'), ("skin", 'showPicker("skin")'),
    ("books", "我的作品"),
    ("workflow", "工作流建书"), ("outline","工作流建书"),
    ("statistics", "码字统计"), ("ideas", "灵感素材"), ("settings", "设置"),
    ("pet", 'launch(app,"设置",true);app.panes.pet.settings.set("桌宠")'),
    ("agent", "Agent 写作"), ("story-ledger","Agent 写作"), ("memory","记忆"), ("resources","写作资源"),
    ("skills","技能"), ("listen", "听书"), ("model", "模型管理"),
    ("proposal","Agent 写作"), ("conversation","Agent 写作"), ("branches","Agent 写作"),
    ("feedback", "问题反馈"), ("cover", "封面制作"), ("study", "竞品拆书"),
    ("prompts", "提示词管理"), ("weixin", "微信机器人"), ("updates", "检查更新"),
    ("ranks", "榜单风向"), ("history", "工作流历史"), ("backup", "备份与恢复"),
    ("writing", 'launch(app,"首页",true);app.navigation.enter()'),
    ("typeset", 'launch(app,"首页",true);app.navigation.enter();app.navigation.typesetting.set(c())'),
    ("preferences", 'launch(app,"首页",true);app.navigation.typesetting.set(null);app.navigation.enter();showPreferences()'),
    ("exit", 'app.navigation.typesetting.set(null);launch(app,"首页",true);app.navigation.enter();setTimeout(showExit,200)'),
    ("dark", 'app.navigation.leave();app.appearance.selectTheme("dark")'),
]
if sys.argv[1:]:
    selected=set(sys.argv[1:])
    assert selected.issubset({name for name,_ in pages})
    pages=[row for row in pages if row[0] in selected]
interval=1650
sections={"memory","resources","skills"}
picker = any(name in ("theme","skin") for name,_ in pages)
if picker:
    shelf = d/"src/workspace/Shelf.tsx"
    local = 'const pick = signal<"theme" | "skin" | null>(null);'
    assert local in shelf.read_text()
    shelf.write_text('export let showPicker: (value:"theme"|"skin"|null) => void;\n'+shelf.read_text().replace(local,local+'\n  showPicker = value => pick.set(value);'))
    src='import { showPicker } from "./src/workspace/Shelf";\n'+src
if any(name in sections for name,_ in pages):
    agent=d/"src/overlays/AgentPage.tsx"
    local='section = signal<Section>("");'
    assert local in agent.read_text()
    agent.write_text("export let showSection: (value:Section) => void;\n"+agent.read_text().replace(local,local+'\n  showSection = value => section.set(value);'))
    src='import { showSection } from "./src/overlays/AgentPage";\n'+src
if any(name == "story-ledger" for name,_ in pages):
    agent=d/"src/overlays/AgentPage.tsx"
    local='section = signal<Section>("");'
    assert local in agent.read_text()
    agent.write_text("export let showLedger: (v:boolean)=>void;\n"+agent.read_text().replace(local,local+'\n  showLedger = value => ledger.set(value);'))
    src='import { showLedger } from "./src/overlays/AgentPage";\n'+src
if any(name == "preferences" for name,_ in pages):
    # Expose the local panel signal only in this isolated screenshot build.
    workspace=d/"src/workspace/Workspace.tsx"
    local='const menu = signal<WritingMenu>("");'
    assert local in workspace.read_text()
    workspace.write_text("export let showPreferences: (open?:boolean) => void;\n"+workspace.read_text().replace(local,local+'\n  showPreferences = (open=true) => menu.set(open?"偏好":"");'))
    src='import { showPreferences } from "./src/workspace/Workspace";\n'+src
if any(name == "exit" for name,_ in pages):
    toolbar=d/"src/workspace/Toolbar.tsx"
    local='const exiting = signal(false);'
    assert local in toolbar.read_text()
    toolbar.write_text("export let showExit: () => void;\n"+toolbar.read_text().replace(local,local+'\n  showExit = () => exiting.set(true);'))
    src='import { showExit } from "./src/workspace/Toolbar";\n'+src
if any(name=="outline" for name,_ in pages):
    src='import { newPlan } from "./src/core/plans";\n'+src
if any(name=="proposal" for name,_ in pages):
    src='import {parseCreationDraft} from "./src/core/creationDraft";\nimport {bookProposalText} from "./src/state/creationDraft";\n'+src
probe = ""
seeded = False
for i,(name,command) in enumerate(pages):
    if name in ("conversation","branches"):
        command=r'''
  if(!b().runs.some(r=>r.turn?.thread==="1")) {
    const t=app.studio.timeline;
    function reply(question:string,output:string,parent?:string) {
      edit(()=>{
        b().runs.unshift({task:"写作对话",model:"样例",inputTokens:12,outputTokens:35,time:Date.now(),applied:false,
          turn:{thread:"1",question,title:"灯塔里的来电"},output});
        t.record(b(),b().runs[0],"1",true,["list_chapters","read_chapter"],parent);
      });
    }
    reply("让江行在开篇发现一条来自过去的线索。","电台里有人在念他的名字。报时声说，现在是二〇二六年。");
    const prev=b().runs[0].pi?.id;
    reply("如果他直接应答呢？","电台那头沉默了一阵。接着，江行听见了自己的声音。");
    reply("先别让他回答。让他留意时间。","他离话筒只剩一指，却停了下来。\n\n**墙上的钟比报时声快了整整一百年。** 门外，守塔人的脚步声越来越近。",prev);
    t.sync(b(),"1");
    app.studio.select("1");
  }
  launch(app,"Agent 写作",true);
'''
        if name=="branches":
            command+='setTimeout(()=>app.studio.timeline.expanded.set(true),150)'
    elif name=="outline":
        command=r'''
  edit(()=>{b().plans.push({...newPlan("样例"),step:2,outlinePosition:[1,0],
      idea:"百年之前的电台",settings:"港口封锁",chapterTargetWords:"2400字",
      outline:"雾中来信\n第一卷 海港｜电台传来秘密讯号\n第一章 雨夜｜江行守夜时发现一个旧频段\n第二章 来信｜百年前的回信送到了码头\n第二卷 灯火｜江行登上停用的灯塔\n第三章 潮汐｜趁退潮登塔，确认来信人的身份。\n第四章 重逢｜迷雾散去，航道重新开放"});});
  launch(app,"工作流建书",true);app.plans.resume();
'''
    elif name=="proposal":
        command=r'''
  launch(app,"Agent 写作",true);
  const creation=parseCreationDraft({entity:"book",fields:{title:"雾中来信",intro:"灯塔每逢大雾，便会收到一封寄自百年前的信。江行守夜的第一天，信封上出现了自己的名字。",category:"悬疑",tags:["灯塔","时间错位"],platform:"起点中文网",perspective:"第三人称",voice:"克制，少用解释。",audience:"悬疑小说读者"}});
  edit(()=>{
    b().runs.unshift({task:"写作对话",model:"样例",inputTokens:8,outputTokens:29,time:Date.now(),applied:false,
      turn:{thread:"2",question:"用灯塔和一封信，帮我开一本悬疑新书。",creation},output:bookProposalText(creation)});
    app.studio.timeline.record(b(),b().runs[0],"2",true,["save_creation_draft"]);
  });
  app.studio.select("2");
'''
    elif name=='story-ledger':
        command='''launch(app,"Agent 写作",true);
  app.storyLedger.open();
  app.storyLedger.begin();
  app.storyLedger.update("summary","江行守在海边的电台旁，雾中传来一声汽笛。");
  app.storyLedger.update("people","江行｜港口电台");
  app.storyLedger.update("unaware","江行｜呼叫的来源");
  app.storyLedger.update("opens","雾中的汽笛");
  app.storyLedger.finish(true);
  app.storyLedger.note.set("江行还不知道是谁在呼叫，也没有认出声音。");
  app.storyLedger.saveCorrection();
  app.storyLedger.close();
  setTimeout(()=>showLedger(true),100)'''
    elif name in sections:
        command=f'launch(app,"Agent 写作",true);setTimeout(()=>showSection("{command}"),100)'
    elif name not in ("home","theme","skin","writing","dark","empty","create","preferences","pet","typeset","exit"):
        command=f'launch(app,"{command}",true)'
    if i and pages[i-1][0] == "create":
        command='app.catalog.cancelBook();launch(app,"首页",true);'+command
    if picker and name not in ("theme","skin"):
        command='showPicker(null);'+command
    if name in {"conversation","branches","memory","resources","skills","proposal"} and any(k=="story-ledger" for k,_ in pages):
        command+=';showLedger(false)'
    if name in {"conversation","branches","proposal"} and any(k in sections for k,_ in pages):
        command+=';showSection("")'
    if not seeded and name not in ("empty", "books-empty") and not (fresh and name == "create"):
        command=fixture + command
        seeded=True
    # Each marker comes from the guest, after navigation and the resulting render.
    if name == "exit" and any(k=="preferences" for k,_ in pages):
        command='showPreferences(false);'+command
    probe += f'  setTimeout(()=>{{{command};setTimeout(()=>writeFile(disk.dataDir+"/preview-{name}","ready"),650)}},{interval*i});\n'
probe += f"  setTimeout(()=>Application.quit(),{interval*len(pages)+500});\n"
src = ('import { launch } from "./src/state/commands";\n'
       'import { networkServices } from "./src/services/network";\n') + src
src = src.replace("    runLocal,\n    streamLocal,\n    qimao,", "    ...networkServices(),")
src = src.replace('<Window id="main">','<Window id="main" defaultSize={{width:'+str(width)+',height:780}}>').replace("/* PROBE */", probe)
(d/"App.tsx").write_text(src)
with socket.socket() as sock:
    sock.bind(("127.0.0.1",0))
    port=str(sock.getsockname()[1])
p=subprocess.Popen([root/".tools/nsh/bin/nsh","run","--port",port],cwd=d,env={**os.environ,"HOME":str(d),"CFFIXED_USER_HOME":str(d)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
try:
    for page,_ in pages:
        deadline = time.monotonic()+10
        while not any(d.glob("Library/**/preview-"+page)):
            if p.poll() is not None or time.monotonic()>deadline:
                raise RuntimeError("Guest did not reach "+page)
            time.sleep(.075)
        children=subprocess.check_output(["pgrep","-P",str(p.pid)]).decode().split()
        assert len(children)==1 and os.getpgid(int(children[0]))==p.pid
        window=subprocess.check_output([d/"win",children[0]]).decode().strip()
        assert window.isdecimal()
        subprocess.run(["screencapture","-x","-o","-l",window,out/(page+".png")],check=True)
        print(page,window,flush=True)
    p.wait(timeout=10)
finally:
    if p.poll() is None and os.getpgid(p.pid)==p.pid:
        os.killpg(p.pid,15)
    print(p.communicate(timeout=10)[0])
assert p.returncode==0
