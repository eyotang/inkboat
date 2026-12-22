import { View, Scroll, windowSize, signal, type ScrollRef } from "nsh";
import type { ApplicationState } from "../state/application";
import { AgentComposer } from "./AgentComposer";
import type { TaskPane } from "./AgentTaskPane";
import { Studio } from "./Studio";

export function AgentChat(p: {
  app: ApplicationState;
  split: boolean;
  pane: TaskPane;
}) {
  const app = p.app,
    m = app.studio;
  const showStudy = signal(false);
  const study = () => showStudy() || m.breakdown.running();
  const welcome = () =>
    !m.history().length &&
    !p.pane.views().length &&
    !m.agent.preview() &&
    !m.preview() &&
    !study() &&
    !m.message() &&
    !app.queue.next() &&
    !app.queue.batch.planning() &&
    !app.queue.message() &&
    !app.assistant.idea();
  const body = () => ({
    width: "100%" as const,
    alignSelf: "center" as const,
    maxWidth: 1100,
    paddingHorizontal: p.split
      ? 14
      : Math.min(28, Math.max(16, windowSize().width * 0.02)),
  });
  let view: ScrollRef | undefined,
    last = "",
    follow = true;
  function resized(height: number) {
    const turn =
      m.threadId() +
      "/" +
      (m.history()[0]?.pi?.id || m.history()[0]?.time || "") +
      "/" +
      (m.agent.preview()?.steps.length ?? "") +
      (m.agent.preview()?.locating ? "/locating" : "");
    if (last !== turn) follow = true;
    last = turn;
    if (follow && height > 0) view?.scrollTo({ y: height, animated: false });
  }
  return (
    <View class="flex-1">
      <Scroll
        class={welcome() ? "hidden" : "flex-1"}
        ref={(v) => {
          view = v;
        }}
        onScroll={(e) => {
          follow = e.contentSize.height - e.offset.y - e.size.height < 70;
        }}
      >
        <View
          class="pt-6 pb-4"
          style={body()}
          onLayout={(e) => resized(e.bounds.size.height)}
        >
          <Studio app={app} study={study} pane={p.pane} />
        </View>
      </Scroll>
      <Scroll
        class={welcome() ? "flex-1" : ""}
        style={
          welcome()
            ? {}
            : { maxHeight: Math.max(116, windowSize().height * 0.42) }
        }
      >
        <View
          class="pb-3.5"
          style={{
            ...body(),
            maxWidth: welcome() ? 792 : 1100,
            paddingTop: welcome() ? 20 : 8,
          }}
        >
          <AgentComposer
            app={app}
            split={p.split}
            studying={study()}
            files={() => showStudy.set(!showStudy())}
          />
        </View>
      </Scroll>
    </View>
  );
}
