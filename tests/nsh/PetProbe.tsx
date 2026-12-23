// Render the companion on the test surface. The headless window driver only
// exposes bounds and the close button for a real secondary window.
import { Text, View, mount, untracked } from "nsh";
import { Window } from "nsh/desktop";
import { Action } from "../../src/ui/Action";
import { createApplication } from "../../src/state/application";
import { desktop } from "../../src/platform/desktop";
import { installPet } from "../../src/workspace/PetAssets";
import { Companion } from "../../src/overlays/Pet";
import { write } from "../../src/core/library";
import type { RecordStatus } from "../../src/core/records";
import { petDefaults } from "../../src/core/pets";
function Probe() {
  const app = createApplication(
    {
      ...desktop,
      dataDir: null,
      storage: {
        getItem: async (key) =>
          key === "desktop-pet.v1"
            ? JSON.stringify({ ...petDefaults, enabled: true })
            : null,
        setItem: async () => {},
        removeItem: async () => {},
      },
      pane: () => ({ close() {}, resize() {} }),
    },
    {
      streamLocal: async () => {
        throw Error();
      },
      runLocal: async () => {
        throw Error();
      },
      sound: { play() {}, set: async () => {} },
      qimao: async () => [],
    },
  );
  const {
    session,
    panes: { pet },
    desk,
  } = app;
  session.ready.set(true);
  app.navigation.enter();
  untracked(() => {
    desk.prefs().otherDaily = 4;
    desk.prefs().modelDaily = 2;
  });
  installPet(app);
  function job(status: RecordStatus) {
    app.records.rows.set([
      {
        book: "作品",
        bookId: 1,
        task: "写作",
        model: "离线测试",
        duration: 0,
        inputTokens: 0,
        outputTokens: 0,
        image: false,
        start: 1,
        status,
      },
    ]);
  }
  function recordDraft(value: string, ai = false) {
    write(session.c(), session.c().body + value, new Date(), ai);
    session.data.set({ ...session.data() });
  }
  return (
    <View class="flex-1 gap-1">
      <Text>{pet.prefs().enabled ? pet.notice().state : "隐藏"}</Text>
      <Text>{pet.notice().message}</Text>
      <Text>{pet.settings()}</Text>
      <Text>{app.palette.detail()}</Text>
      <View class="flex-row flex-wrap gap-2">
        <Action label="输入" run={() => recordDraft("舟")} />
        <Action label="手写" run={() => recordDraft("行千里")} />
        <Action label="采纳" run={() => recordDraft("江海", true)} />
        <Action label="专注" run={() => desk.focus.set(!desk.focus())} />
        <Action label="保存异常" run={() => session.status.set("保存失败")} />
        <Action label="执行" run={() => job("生成中")} />
        <Action label="完成" run={() => job("成功")} />
        <Action label="失败" run={() => job("失败")} />
        <Action label="取消" run={() => job("已取消")} />
      </View>
      <View style={{ width: 264, height: 300 }}>
        <Companion app={app} />
      </View>
    </View>
  );
}
mount(() => <Window id="main">{Probe}</Window>);
