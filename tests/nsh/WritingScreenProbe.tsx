import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Action } from "../../src/ui/Action";
import { createWritingScreen } from "../../src/state/writingScreen";
import type { Desktop } from "../../src/persistence/ports";

type Mode = ReturnType<ReturnType<Desktop["window"]>["mode"]>;
function Probe() {
  const mode = signal<Mode>("maximized");
  const log = signal("");
  const shelf = signal(false);
  const focus = signal(false);
  let reject = false;
  const screen = createWritingScreen(
    {
      mode,
      close() {},
      set(value) {
        if (reject) throw Error("denied");
        log.update((s) => s + "/" + value);
      },
    },
    shelf,
    focus,
  );
  return (
    <View>
      <Text>{screen.active() ? "退出全屏" : "全屏"}</Text>
      <Text>{screen.warning()}</Text>
      <Text>{"请求" + log()}</Text>
      <Action label="切换" run={screen.toggle} />
      <Action label="系统进入" run={() => mode.set("fullScreen")} />
      <Action label="系统退出" run={() => mode.set("normal")} />
      <Action label="离开" run={() => shelf.set(true)} />
      <Action label="打开" run={() => shelf.set(false)} />
      <Action
        label="拒绝"
        run={() => {
          reject = true;
        }}
      />
    </View>
  );
}
mount(() => <Window id="main">{Probe}</Window>);
