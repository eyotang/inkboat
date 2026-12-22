import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Button } from "nsh/base";
import { desktop } from "../src/platform/desktop";
import {
  createApplication,
  type ApplicationState,
} from "../src/state/application";
import { createWritingDirectory } from "../src/state/writingDirectory";
import { sectionAt } from "../src/core/sections";
import { book } from "../src/core/library";

function Probe() {
  const app = createApplication(
    { ...desktop, dataDir: null },
    {
      sound: { play() {}, async set() {} },
      qimao: async () => [],
      async runLocal() {
        throw Error("不应调用");
      },
      async streamLocal() {
        throw Error("不应调用");
      },
    },
  );
  void app.session.load();
  return (
    <View class="flex-1">
      {app.session.ready() ? <Commands app={app} /> : null}
    </View>
  );
}

function Commands(p: { app: ApplicationState }) {
  const app = p.app;
  const {
    session,
    order,
    bookTransfer: transfer,
    workflow: { outline },
  } = app;
  const { b, repo } = session;
  const reactive = signal(false),
    report = signal("");
  // Flip the policy before its next render to exercise the final guards
  // with all old handles and exactly the same book and save revision.
  let pending = false;
  session.bindWritingAccess({
    contentLocked: () => false,
    actionLocked: () => false,
    structureLocked: () => reactive() || pending,
  });
  const d = createWritingDirectory(app);
  function prepare() {
    d.manage("chapter", 0, true);
    d.show("sort", 0, { x: 0, y: 0 });
    order.info.show(sectionAt(b(), "volume", 0));
    order.info.title.set("晚到的卷名");
    transfer.openChapters("第一卷");
    transfer.target.set(book(2));
    transfer.all();
    outline.begin("chapter", 0);
    outline.title.set("来自大纲的改名");
    d.begin(0);
    d.name.set("过期章名");
  }
  async function late() {
    prepare();
    const chapter = order.payload("chapter", 0),
      volume = order.payload("volume", 0);
    const before = repo.current();
    pending = true;
    order.info.save();
    d.finish();
    d.sections.submit();
    d.sections.restore(b().sectionTrash![0]);
    d.add();
    d.create();
    order.sort("volume_title");
    order.drop("volume", 1, volume);
    order.drop("chapter", 1, chapter, true);
    order.drop("volume", 1, chapter);
    outline.save();
    await transfer.accept();
    const rejection = transfer.message();
    transfer.close();
    transfer.openChapters("第一卷");
    report.set(
      "写入" +
        (repo.current() - before) +
        "次 · " +
        rejection +
        " · " +
        (transfer.mode() ?? "没有新导入"),
    );
  }
  function readMenu() {
    d.show("chapter", 0, { x: 0, y: 0 });
    // Simulate a new body checkpoint without changing this menu's target.
    session.edit(() => (b().chapters[1].body += "潮声"));
    d.act(({ item }) => d.exportRows(item), true);
  }
  return (
    <View class="flex-1 gap-2 p-2">
      <Text>{session.status()}</Text>
      <Text>{report()}</Text>
      <Text>{order.message()}</Text>
      <Text>{order.info.error()}</Text>
      <Text>{outline.error()}</Text>
      <Text>{d.sections.error()}</Text>
      <Text>
        {d.editing() &&
        d.sections.view() &&
        d.menu() &&
        transfer.destination() &&
        order.info.open()
          ? "操作已准备"
          : ""}
      </Text>
      <Text>
        {reactive() &&
        !d.editing() &&
        !d.sections.view() &&
        !d.menu() &&
        !transfer.mode() &&
        !order.info.open()
          ? "操作已撤下"
          : ""}
      </Text>
      <Text>
        {transfer.mode() === "导出作品"
          ? "导出第" + ([...transfer.selected()][0] + 1) + "章"
          : ""}
      </Text>
      <Button onPress={late}>
        <Text>迟到提交</Text>
      </Button>
      <Button onPress={prepare}>
        <Text>预备</Text>
      </Button>
      <Button onPress={() => reactive.set(true)}>
        <Text>恢复生成</Text>
      </Button>
      <Button onPress={readMenu}>
        <Text>后台保存后导出</Text>
      </Button>
    </View>
  );
}
mount(() => <Window id="main">{Probe}</Window>);
