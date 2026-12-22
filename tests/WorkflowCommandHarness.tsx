// Exercise the same command handlers as a menu or a late native callback,
// without relying on disabled controls to suppress the event.
import { mount, signal, View, Text, cleanup } from "nsh";
import { Window } from "nsh/desktop";
import { Button } from "nsh/base";
import { desktop } from "../src/platform/desktop";
import { createApplication } from "../src/state/application";
import { draftHistory } from "../src/workspace/DraftHistory";
import type { Run } from "../src/core/writing";

const output = (text: string): Run => ({
  model: "local",
  task: "正文",
  time: Date.now(),
  output: text,
  inputTokens: 1,
  outputTokens: 1,
  applied: false,
});
function Commands() {
  const stream = signal(0),
    inserted = signal(0),
    feedback = signal(""),
    mode = signal(false);
  let release: (() => void) | undefined;
  const app = createApplication(
    { ...desktop, dataDir: null },
    {
      sound: { play() {}, async set() {} },
      qimao: async () => [],
      async runLocal() {
        throw Error("意外调用");
      },
      async streamLocal(_model, _text, chunk, _signal, options) {
        if (options?.workflowScene) {
          stream.set(stream() + 1);
          chunk("渡船还未到。");
          await new Promise<void>((resolve) => {
            release = resolve;
          });
          return output("旧港入夜。");
        }
        chunk("旧候选");
        return output("旧候选");
      },
    },
  );
  const {
    session: s,
    assistant: a,
    workflow: w,
    manuscript: m,
    suggestion: g,
  } = app;
  const h = draftHistory(app);
  let editing: ReturnType<typeof h.beginFormatting> | undefined;
  cleanup(w.bindMode(mode));
  cleanup(
    m.attach({
      insert() {
        inserted.update((n) => n + 1);
        return true;
      },
      focus() {},
      locate() {
        return true;
      },
    }),
  );
  void s.load();
  const commands: Record<string, () => void> = {
    准备() {
      a.model.set("local");
      a.idea.set("旧指令");
      a.selection.mark({ start: 0, end: 1 });
      const candidate = s.b().runs[0];
      a.selection.remember(candidate, a.selection.current());
      a.review(candidate);
      editing = h.beginFormatting();
      void g.generate();
    },
    开始() {
      w.start();
    },
    停止() {
      w.cancel();
    },
    暂停() {
      w.pause();
    },
    放行() {
      release?.();
    },
    切章() {
      m.selectChapter(1 - s.b().index);
    },
    切书() {
      m.selectBook(1 - s.data().index);
    },
    切模式() {
      mode.update((x) => !x);
    },
    迟到回调() {
      const before = s.repo.current();
      g.accept();
      a.applySelection();
      a.acceptText(false);
      m.insert("浮窗");
      m.setChapter("title", "旧章名");
      m.setChapter("volume", "误改卷");
      m.rename("误改章");
      m.input("替换正文", "paste");
      h.input("普通输入", "key");
      h.move("undo");
      editing?.save(() => {
        s.c().body = "旧的排版事务";
      });
      m.recover(0);
      m.keep();
      m.newChapter();
      m.reorder(1);
      app.navigation.volumeInput.set("新卷");
      app.navigation.addVolume();
      feedback.set("写入" + (s.repo.current() - before) + "次");
    },
    修改() {
      m.setChapter("title", "回潮");
      m.input("作者手稿", "key");
    },
    插入() {
      m.insert("即时");
    },
    选区() {
      a.applySelection();
    },
    恢复() {
      m.recover(0);
    },
  };
  return (
    <View class="flex-1 p-3">
      <Text>{s.status()}</Text>
      <Text>{w.task()?.status ?? "无任务"}</Text>
      <Text>{w.message()}</Text>
      <Text>挂起{stream()}</Text>
      <Text>插入{inserted()}</Text>
      <Text>{feedback()}</Text>
      <Text>{s.c().body}</Text>
      <Text>{s.c().title}</Text>
      <Text>{g.valid() ? "可续写" : "不可续写"}</Text>
      <Text>
        {a.selection.canReplace(a.activeRun()) ? "可替换" : "不可替换"}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        {Object.entries(commands).map(([title, action]) => (
          <Button class="w-28 h-8" onPress={action}>
            <Text>{title}</Text>
          </Button>
        ))}
      </View>
    </View>
  );
}
mount(() => <Window id="main">{Commands}</Window>);
