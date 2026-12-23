import { interfaceFont } from "../ui/typography";
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { feedback } from "../ui/Action";

const ink = "text-[#332c26] dark:text-[#f2eee7]";
const caption = "text-xs text-[#6b6156] dark:text-[#cec6bc]";
const font = { fontFamily: interfaceFont };
export function PendingThreads(p: {
  app: ApplicationState;
  chat?: () => void;
}) {
  const m = p.app.studio;
  return (
    <View class={m.agent.jobs.items().length ? "gap-1" : "hidden"}>
      {m.agent.jobs.items().map((job) => (
        <View class="gap-1 rounded-md bg-[#99745112] py-1 px-2">
          <Button
            class={"py-1" + feedback}
            accessibilityLabel={"切回对话 · " + job.question.slice(0, 28)}
            onPress={() => {
              m.select(job.id);
              p.chat?.();
            }}
          >
            <Text class={caption}>{job.status}</Text>
            <Text class={"text-sm line-clamp-2 " + ink} style={font}>
              {job.question}
            </Text>
          </Button>
          <Button
            accessibilityLabel={"取消本轮 · " + job.question.slice(0, 28)}
            onPress={() => m.agent.jobs.release(job.id)}
          >
            <Text class={caption}>取消本轮</Text>
          </Button>
        </View>
      ))}
    </View>
  );
}
