import { mount, Text, View, signal } from "nsh";
import { Window } from "nsh/desktop";
import { desktop } from "../../src/platform/desktop";
import { createApplication } from "../../src/state/application";
import { synthesize } from "../../src/services/speech";
import { Workspace } from "../../src/workspace/Workspace";

// Late completions are intentional: a stopped request must never advance the reader.
function App() {
  const last = signal(""),
    stops = signal(0),
    count = signal(0);
  const offline = async () => {
    throw Error("Unexpected network request");
  };
  const app = createApplication(
    {
      ...desktop,
      dataDir: null,
      playSpeech(audio, rate, volume) {
        count.set(count() + 1);
        last.set(
          "云端/" +
            rate.toFixed(2) +
            "/" +
            volume.toFixed(2) +
            " " +
            audio.format,
        );
        return {
          done: new Promise<boolean>((resolve) =>
            setTimeout(() => resolve(true), 420),
          ),
          stop: () => stops.set(stops() + 1),
        };
      },
      speak(value, voice, rate, pitch, volume) {
        count.set(count() + 1);
        last.set(
          voice +
            "/" +
            rate +
            " " +
            value +
            (pitch === 1 && volume === 1 ? "" : " " + pitch + "/" + volume),
        );
        return {
          done: new Promise<boolean>((resolve) =>
            setTimeout(() => resolve(value !== "故障。"), 300),
          ),
          stop: () => stops.set(stops() + 1),
        };
      },
    },
    {
      synthesize,
      sound: { play: () => {}, set: async () => {} },
      qimao: offline,
      streamLocal: offline,
      runLocal: offline,
    },
  );
  void app.session.load();
  return (
    <View class="flex-1">
      <Text class="text-xs">
        模拟 · {count()} / 停止 · {stops()} / {last()}
      </Text>
      <Workspace app={app} />
    </View>
  );
}
mount(() => <Window id="main">{App}</Window>);
