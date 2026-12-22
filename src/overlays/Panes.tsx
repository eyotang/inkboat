import { cardDetails } from "../core/cards";
import { bookLabel } from "../core/identity";
import { Scroll, Text, View, signal } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { Phone } from "./Phone";
export { Phone };
type Props = { app: ApplicationState };
export function Reference(p: Props) {
  const app = p.app;
  const { b } = app.session;
  const query = signal("");
  return (
    <Scroll class="flex-1 bg-[#f7f3e7] dark:bg-[#193330]">
      <View class="gap-3 p-4">
        <Text class="text-xl dark:text-white">
          {bookLabel(app.session.data(), b())}
        </Text>
        <Text class="dark:text-white">{b().notes || "暂无作品设定"}</Text>
        <View class="flex-row flex-wrap gap-2">
          {["", "角色", "设定", "灵感", "参考", "大纲", "时间线"].map((x) => (
            <Action label={x || "全部"} run={() => query.set(x)} />
          ))}
        </View>
        {b()
          .cards.filter((c) => !c.removed && (!query() || c.kind === query()))
          .map((c) => (
            <View class="gap-2">
              <Text class="text-base font-bold dark:text-white">
                {c.kind} · {c.title}
              </Text>
              <Text class="dark:text-white">{cardDetails(c)}</Text>
            </View>
          ))}
      </View>
    </Scroll>
  );
}
export function Panes(p: Props) {
  const app = p.app;
  const m = app.panes;
  const { prefs, change, ready } = m.pet;
  return (
    <View class="gap-1">
      <View class="flex-row flex-wrap gap-2">
        <Action
          label="同步手机预览"
          run={() => m.show("phone", () => <Phone app={app} />)}
        />
        <Action
          label="独立参考窗口"
          run={() => m.show("reference", () => <Reference app={app} />)}
        />
        <Action
          label="显示桌宠"
          selected={prefs().enabled}
          disabled={!ready()}
          run={() => change({ enabled: true })}
        />
        <Action
          label="小号桌宠"
          selected={prefs().size === 160}
          disabled={!ready()}
          run={() => change({ size: 160 })}
        />
        <Action
          label="标准桌宠"
          selected={prefs().size === 200}
          disabled={!ready()}
          run={() => change({ size: 200 })}
        />
        <Action
          label="大号桌宠"
          selected={prefs().size === 260}
          disabled={!ready()}
          run={() => change({ size: 260 })}
        />
        <Action
          label="隐藏桌宠"
          disabled={!prefs().enabled}
          run={() => change({ enabled: false })}
        />
      </View>
      <Text class="dark:text-white">{m.pet.error() || m.message()}</Text>
    </View>
  );
}
