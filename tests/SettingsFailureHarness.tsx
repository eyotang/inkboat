import { ToastHost } from "../src/overlays/ToastHost";
import { positionPreferenceKey } from "../src/core/writingPosition";
import { mount, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Button } from "nsh/base";
import { createApplication } from "../src/state/application";
import { desktop } from "../src/platform/desktop";
import { SettingsCenter } from "../src/overlays/SettingsCenter";
function Harness() {
  let measuringSettings = false;
  let fail = true,
    positionWrites = 0;
  const app = createApplication(
    {
      ...desktop,
      dataDir: null,
      storage: {
        keys: async () => {
          const keys = await desktop.storage.keys!();
          // Startup can enumerate keys for pending chapter indexes too.
          if (
            measuringSettings &&
            keys.includes("test-late") &&
            !keys.includes("ew-cache-late")
          )
            await desktop.storage.setItem("ew-cache-late", "new");
          return keys;
        },
        getItem: (key) => desktop.storage.getItem(key),
        removeItem: (key) => desktop.storage.removeItem(key),
        setItem: async (key, data) => {
          const mode = await desktop.storage.getItem("test-mode");
          if (
            mode === "position" &&
            key === positionPreferenceKey &&
            ++positionWrites === 2
          )
            throw Error("合成位置回滚故障");
          if (
            fail &&
            key === (mode === "copy" ? "library.v1.backup" : "library.v1")
          ) {
            fail = false;
            throw Error("合成主库写入故障");
          }
          await desktop.storage.setItem(key, data);
        },
      },
    },
    {
      sound: { play() {}, async set() {} },
      qimao: async () => [],
      async runLocal() {
        throw Error();
      },
      async streamLocal() {
        throw Error();
      },
    },
  );
  void app.session.load();
  return (
    <View class="flex-1">
      <Text>{app.session.status()}</Text>
      <Text>
        {"当前字体 " +
          (app.fonts.selected() || "默认") +
          "，音效 " +
          app.desk.prefs().tone}
      </Text>
      <Button
        onPress={() => {
          measuringSettings = true;
          app.navigation.settingsOpen.set(true);
        }}
      >
        <Text>设置</Text>
      </Button>
      {app.navigation.settingsOpen() ? <SettingsCenter app={app} /> : null}
      <ToastHost app={app} />
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
