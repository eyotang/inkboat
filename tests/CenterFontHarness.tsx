import { ToastHost } from "../src/overlays/ToastHost";
import { mount, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { desktop } from "../src/platform/desktop";
import { createApplication } from "../src/state/application";
import { SettingsCenter } from "../src/overlays/SettingsCenter";

// Exercise the real font picker and registration flow with in-memory ports only.
function Harness() {
  let index = 0;
  const names = [
    "样张.txt",
    "巨幅.otf",
    "错误文件头.ttf",
    "空字库.ttf",
    "海风.ttf",
    "同一文件.otf",
    "海风.ttf",
  ];
  const bytes = new Uint8Array([0, 1, 0, 0, 0, 1, 0, 16, 0, 0, 0, 0]);
  const files = new Map<string, Uint8Array>();
  const app = createApplication(
    {
      ...desktop,
      dataDir: "/合成测试",
      comparePromptFile: undefined,
      async pick() {
        const name = names[index++];
        if (!name) return;
        return {
          name,
          file: {
            size:
              name === "空字库.ttf"
                ? 0
                : name === "巨幅.otf"
                  ? 50 * 1024 * 1024 + 1
                  : bytes.length,
            text: async () => "",
            arrayBuffer: async () => {
              if (name === "巨幅.otf" || name === "样张.txt")
                throw Error("应先校验文件");
              if (name === "错误文件头.ttf") return new Uint8Array(12).buffer;
              return bytes.buffer;
            },
          },
        };
      },
      async atomic(path, data) {
        if (typeof data === "string") await desktop.storage.setItem(path, data);
        else files.set(path, data);
      },
      async readBytes(path) {
        return files.get(path) ?? new Uint8Array();
      },
      async readText(path) {
        return (await desktop.storage.getItem(path))!;
      },
      async font(data) {
        if (data.byteLength !== bytes.length) throw Error("未登记的字体");
        return { family: "海风合成体" };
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
  void app.session.load();
  return (
    <View class="flex-1">
      <Text>{app.session.status()}</Text>
      <Text>{"应用字体 · " + (app.fonts.family() || "系统")}</Text>
      <Button class="h-8" onPress={() => app.navigation.settingsOpen.set(true)}>
        <Text>设置</Text>
      </Button>
      {app.navigation.settingsOpen() ? <SettingsCenter app={app} /> : null}
      <ToastHost app={app} />
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
