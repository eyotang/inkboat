import { mount, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Window } from "nsh/desktop";
import { createRemote } from "../src/state/remote";
import { RequestReview } from "../src/overlays/RequestReview";

function Harness() {
  const remote = createRemote();
  const status = signal<string[]>([]);
  const requests = [
    new AbortController(),
    new AbortController(),
    new AbortController(),
  ];
  let stale = false;
  const code = "[远程:deepseek] sample";
  function start() {
    requests.forEach((r, i) => {
      const label = "测试书" + (i + 1);
      const done = (s: string) => status.update((rows) => [...rows, label + s]);
      void remote
        .authorize(
          code,
          JSON.stringify({ label }),
          r.signal,
          undefined,
          undefined,
          {
            label,
            verify() {
              if (stale && i === 1) throw Error("第二本书已修改");
            },
          },
        )
        .then(
          () => done("已授权"),
          () => done("已取消"),
        );
    });
  }
  return (
    <View class="flex-1">
      <Button onPress={start}>
        <Text>三项核对</Text>
      </Button>
      {status().map((s) => (
        <Text>{s}</Text>
      ))}
      {remote.pending() ? <RequestReview review={remote.pending()!} /> : null}
      <View class="absolute top-1 left-1 flex-row gap-3">
        <Button onPress={() => requests[1].abort()}>
          <Text>终止第二项</Text>
        </Button>
        <Button
          onPress={() => {
            stale = true;
          }}
        >
          <Text>修改第二本</Text>
        </Button>
        <Button onPress={remote.clear}>
          <Text>清空会话</Text>
        </Button>
      </View>
    </View>
  );
}
mount(() => <Window id="main">{Harness}</Window>);
