import { ToastHost } from "../src/overlays/ToastHost";
import { exportArchive,pack,unpack,digest } from "../src/exchange/archive";
import { initial } from "../src/core/library";
import { mount, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { desktop } from "../src/platform/desktop";
import { createApplication } from "../src/state/application";
import { scenes } from "../src/core/prompts/catalog";
import { SettingsCenter } from "../src/overlays/SettingsCenter";

// All paths are synthetic keys in the test runner's in-memory storage.
function Harness() {
  const root = "/合成测试",
    storage = desktop.storage;
  let zip: Uint8Array | undefined;
  const files = new Map<string, Uint8Array>();
  const app = createApplication(
    {
      ...desktop,
      storage:{
        getItem: key=>storage.getItem(key),
        removeItem: key=>storage.removeItem(key),
        async setItem(key,value){
          await storage.setItem(key,value);
          if(key==="ai.invocations.v1"&&await storage.getItem("fixture-record-fail")){
            await storage.removeItem("fixture-record-fail");
            throw Error("模拟调用记录写入后报错");
          }
          if(key==="model.local.scene.agent_writer"&&await storage.getItem("fixture-model-fail"))throw Error("模拟模型写入后报错");
        },
      },
      dataDir: root,
      async rankFiles(){
        return (await storage.keys!()).filter(k=>k.startsWith(root+"/rank-")).map(k=>({name:k.slice(root.length+1),size:1,time:1}));
      },
      async removeRank(entry){await storage.removeItem(root+"/"+entry.name);},
      async restart(){
        const n=Number(await storage.getItem("probe.restart")||"0")+1
        await storage.setItem("probe.restart",String(n))
        if(n===1&&await storage.getItem("restart.fail"))throw Error("模拟重启失败")
      },
      async font(bytes){
        await storage.setItem("probe.registered",digest(bytes))
        if(await storage.getItem("font.fail"))throw Error("无法注册")
        return {family:"合成字形"}
      },
      async scanBackupFolder() {
        return (await storage.getItem("fixture-scan")) ?? "";
      },
      async droppedSize(path) {
        const bytes = files.get(path);
        if (!bytes) throw Object.assign(Error(), { code: "ENOENT" });
        return bytes.length;
      },
      async comparePromptFile(id, expected, text) {
        const file = scenes.find((s) => s.id === id);
        if (!file) return false;
        const path = root + "/砚舟提示词/" + file.name + ".md";
        const bytes = files.get(path);
        if ((bytes ? new TextDecoder().decode(bytes) : null) !== expected)
          return false;
        files.set(path, new TextEncoder().encode(text));
        return true;
      },
      async ensureDirectory(path) {
        if (path === root + "/砚舟提示词") {
          await storage.setItem("fixture-prompt-directory", path);
          return;
        }
        if (path.endsWith("-失败")) throw Error();
        await storage.setItem("fixture-directory", path);
      },
      async archiveEntries(folder) {
        const rows = [];
        for (let i = 0; i < 3; i++) {
          const data = await storage.getItem(
            folder + "/inkboat-auto-" + i + ".json",
          );
          if (data)
            rows.push({
              slot: i + 1,
              size: data.length,
              time: 1714440000000 + i * 1000,
            });
        }
        return rows.reverse();
      },
      async atomic(path, data) {
        if(path.endsWith("/inkboat-recovery.json") && await storage.getItem("restart.copyFail") && await storage.getItem("zip.restore.pending")){
          const failures=Number(await storage.getItem("probe.copies")||"0")
          await storage.setItem("probe.copies",String(failures+1))
          if(failures<2)throw Error("副本写入失败")
        }
        if(path.endsWith("/inkboat-library.json") && await storage.getItem("font.commitFail") && await storage.getItem("zip.restore.pending"))throw Error("主库写入失败")
        if(path.includes("/font-")&&typeof data!=="string")await storage.setItem(path,JSON.stringify([...data]))
        if (typeof data === "string") {
          await storage.setItem(path, data);
          if(path===await storage.getItem("fixture-rank-fail")){
            await storage.removeItem("fixture-rank-fail");
            throw Error("模拟榜单写入后报错");
          }
        }
        else {
          if (path.includes("/砚舟安全备份-")) {
            const fault = await storage.getItem("fixture-safety-error");
            if (fault === "write") throw Error();
            await storage.setItem("probe.safety-path",path);
            await storage.setItem("probe.safety-data",JSON.stringify([...data]));
            files.set(path, fault==="read" ? data.slice(1) : data);
          } else {
            files.set(path, data);
            if (path.endsWith(".zip")) zip = data;
          }
        }
      },
      async readText(path) {
        const text = await storage.getItem(path);
        if (text === null) throw Object.assign(Error(), { code: "ENOENT" });
        return text;
      },
      async reveal(path) {
        await storage.setItem("fixture-reveal", path);
      },
      async readBytes(path) {
        return files.get(path) ?? new Uint8Array(JSON.parse(await storage.getItem(path)??"[]"));
      },
      async pick() {
        const independent = await storage.getItem("fixture-safety");
        if (!zip && independent) zip = new Uint8Array(JSON.parse(independent));
        if(!zip && await storage.getItem("fixture-font")){
          const bytes=new Uint8Array([0,1,0,0,0,1,0,16,0,0,0,0])
          const id=digest(bytes)
          const data=initial()
          data.books[0].name="备份书"
          zip=exportArchive(data,undefined,true,true,undefined,{selected:id,rows:[{id,label:"纸上春风",createdAt:21}],bytes:{[id]:bytes},skipped:0})
        }
        if (!zip && (await storage.getItem("fixture-position"))) {
          const lib = initial();
          lib.books[0].name = "落潮以后";
          lib.books[0].chapters[0].body = "潮声渐近。\n远处的灯塔亮了。";
          const pkg = unpack(exportArchive(lib));
          const id = pkg.lib.books[0].id, cid = pkg.lib.books[0].lastChapterId;
          delete pkg.files["local-storage.json"];
          pkg.settings["ew-writing-positions"] = JSON.stringify({
            [id]: { [cid]: { pos: 11, scrollTop: 212, docSize: 17, updatedAt: new Date().toISOString() } },
          });
          pkg.settings["ew-ui-preferences"] = JSON.stringify({
            restoreWritingPosition: false,
            uiFontSize: 18,
            hiddenMenus: ["agentPi","books","unknown","settings"],
          });
          zip = pack(pkg);
        }
        if (!zip && (await storage.getItem("fixture-goals"))) {
          const lib = initial();
          lib.books[0].name = "新目标";
          Object.assign(lib.preferences, {
            tone: 2,
            typingEffect: "mist",
            focusMode: true,
            minutes: 30,
            copies: 8,
            typewriter: 60,
            fontSize: 21,
            lineHeight: 38,
            wordCountMode: "text",
          });
          lib.preferences.otherDaily = 1234;
          lib.preferences.modelDaily = 0;
          zip = exportArchive(lib);
        }
        if (!zip) return;
        const bytes = zip.slice();
        return {
          name: "合成备份.zip",
          file: {
            size: bytes.length,
            text: async () => "",
            arrayBuffer: async () => bytes.buffer,
          },
        };
      },
    },
    {
      sound: { play() {}, async set() {} },
      qimao: async () => [],
      async runLocal() {
        throw Error("禁止网络调用");
      },
      async streamLocal() {
        throw Error("禁止网络调用");
      },
    },
  );
  let block=false
  app.closing.beforeLeave(()=>{
    if(block && !app.exchange.staged() && app.session.previousPath()){
      block=false
      return false
    }
    return true
  })
  void storage.getItem("restart.block").then(value=>{block=!!value})
  void app.session.load();
  return (
    <View class="flex-1">
      <Text>{app.session.status()}</Text>
      <Text>{"作品总数 " + app.session.data().books.length}</Text>
      <Text>{"备份时间 " + (app.backups.lastBackupAt() || "暂无")}</Text>
      <Text>{app.navigation.message()}</Text>
      <Text>{"已选字体 "+app.fonts.label()}</Text>
      <Button class="h-8" onPress={() => app.navigation.settingsOpen.set(true)}>
        <Text>设置</Text>
      </Button>
      {app.navigation.settingsOpen() ? <SettingsCenter app={app} /> : null}
      <ToastHost app={app} />
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
