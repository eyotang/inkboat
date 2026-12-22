import { mount, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { createApplication } from "../src/state/application";
import { desktop } from "../src/platform/desktop";
import { Artist } from "../src/overlays/Artist";

function Harness() {
  let fail = true;
  const app = createApplication(
    {
      ...desktop,
      dataDir: null,
      storage: {
        getItem: (k) => desktop.storage.getItem(k),
        removeItem: (k) => desktop.storage.removeItem(k),
        async setItem(k, v) {
          if (
            fail &&
            k === "library.v1" &&
            JSON.parse(v).books[0].artist?.length
          ) {
            fail = false;
            throw Error("模拟图库首次写入失败");
          }
          await desktop.storage.setItem(k, v);
        },
      },
    },
    {
      async image() {
        return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
      },
      sound: { play() {}, async set() {} },
      qimao: async () => [],
      async runLocal() {
        throw Error("不应请求文字模型");
      },
      async streamLocal() {
        throw Error("不应请求文字模型");
      },
    },
  );
  void app.session.load();
  return (
    <View class="flex-1">
      <Text>{app.session.status()}</Text>
      <Button class="h-8" onPress={app.artist.open}>
        <Text>画师</Text>
      </Button>
      {app.artist.visible() ? <Artist app={app} /> : null}
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
