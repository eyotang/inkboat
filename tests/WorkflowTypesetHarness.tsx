import { mount, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { desktop } from "../src/platform/desktop";
import { createApplication } from "../src/state/application";
import { createFormatSelection } from "../src/workspace/SelectionTools";
import { Typeset } from "../src/workspace/Typeset";

// The writer may reach a chapter after the author has entered its formatting
// panel. Hold that transition on demand without a network or a wall clock.
function Harness() {
  let release: (() => void) | undefined;
  const app = createApplication(
    { ...desktop, dataDir: null },
    {
      qimao: async () => [],
      sound: { play() {}, async set() {} },
      async runLocal() {
        throw Error("意外请求");
      },
      async streamLocal() {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return {
          model: "local",
          task: "正文",
          output: "改写后的本章。",
          time: Date.now(),
          inputTokens: 1,
          outputTokens: 1,
          applied: false,
        };
      },
    },
  );
  const formatting = createFormatSelection(app);
  void app.session.load();
  return (
    <View class="flex-1 p-3">
      <View class="flex-row gap-4">
        <Button onPress={() => app.workflow.rewrite("rewrite")}>
          <Text>后台重写</Text>
        </Button>
        <Button onPress={() => release?.()}>
          <Text>交回正文</Text>
        </Button>
        <Text>{app.workflow.task()?.status}</Text>
        <Text>{app.workflow.message()}</Text>
      </View>
      {app.session.ready() ? (
        <Typeset app={app} formatting={formatting} />
      ) : null}
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
