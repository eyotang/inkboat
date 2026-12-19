import {cardDetails} from "../core/cards";
import {bookLabel} from "../core/identity";
import { Canvas, Scroll, Text, View, windowSize, signal } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { count } from "../core/library";
type Props = { app: ApplicationState };
export function Phone(p: Props) {
  const app = p.app;
  const { c } = app.session,
    m = app.panes;
  const width = () =>
    Math.max(100, Math.min(m.prefs().phoneWidth, windowSize().width - 32));
  const progress = signal(0);
  const notch = () => m.prefs().shape;
  return (
    <View class="flex-1 items-center gap-2 py-3 bg-[#dce6df] dark:bg-[#142e2d]">
      <View class="flex-row flex-wrap gap-2">
        {[320, 375, 390, 430].map((n) => (
          <Action
            label={(m.prefs().phoneWidth === n ? "✓ " : "") + String(n)}
            run={() => m.width(n)}
          />
        ))}
      </View>
      <View class="flex-row flex-wrap gap-2">
        {["刘海屏", "灵动岛", "挖孔屏"].map((s) => (
          <Action
            label={(m.prefs().shape === s ? "✓ " : "") + s}
            run={() => m.shape(s)}
          />
        ))}
      </View>
      <View
        class="flex-1 bg-[#faf6e9] border-4 border-[#1a2827] rounded-3xl overflow-hidden"
        style={{ width: width() }}
      >
        <View class="items-center h-9">
          <View
            style={{
              backgroundColor: "#1a2827",
              borderRadius: 12,
              width:
                notch() === "刘海屏" ? 132 : notch() === "灵动岛" ? 86 : 14,
              height: notch() === "挖孔屏" ? 14 : 21,
              marginTop: notch() === "刘海屏" ? -5 : 7,
            }}
          />
        </View>
        <Scroll
          class="flex-1"
          onScroll={(e) =>
            progress.set(
              Math.max(
                0,
                Math.min(
                  100,
                  Math.round(
                    (100 * e.offset.y) /
                      Math.max(1, e.contentSize.height - e.size.height),
                  ),
                ),
              ),
            )
          }
        >
          <View class="px-5 gap-4">
            <Text class="text-xl font-bold text-[#21312b]">{c().title}</Text>
            <Text
              testID="phoneText"
              style={{ fontSize: 18, lineHeight: 32, color: "#2b342f" }}
            >
              {c().body || "当前章节暂无正文"}
            </Text>
          </View>
        </Scroll>
        <Text class="p-3 text-xs text-[#52675d]">
          {count(c().body)} 字 · {width()} 点 · {progress()}%
        </Text>
      </View>
    </View>
  );
}
export function Reference(p: Props) {
  const app = p.app;
  const { b } = app.session;
  const query = signal("");
  return (
    <Scroll class="flex-1 bg-[#f7f3e7] dark:bg-[#193330]">
      <View class="gap-3 p-4">
        <Text class="text-xl dark:text-white">{bookLabel(app.session.data(),b())}</Text>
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
export function Companion(p: Props) {
  const app = p.app;
  return (
    <View
      class="flex-1"
      desktop={{ windowDrag: true }}
      onContextMenu={() => app.panes.close("pet")}
    >
      <Canvas
        class="flex-1"
        draw={(cx, size) => {
          cx.scale(size.width / 160, size.height / 132);
          const dot = (x: number, y: number, r: number, color: string) => {
            cx.beginPath();
            cx.arc(x, y, r, 0, Math.PI * 2);
            cx.fillStyle = color;
            cx.fill();
          };
          const ink = "#1e4942",
            paper = "#fff4db";
          dot(48, 32, 18, ink);
          dot(112, 32, 18, ink);
          dot(80, 62, 51, ink);
          dot(80, 59, 43, paper);
          dot(64, 52, 5, ink);
          dot(96, 52, 5, ink);
          dot(80, 61, 4, ink);
          dot(52, 64, 5, "#efb197");
          dot(108, 64, 5, "#efb197");
          cx.fillStyle = ink;
          cx.fillRect(22, 86, 116, 32);
          cx.fillStyle = paper;
          cx.textAlign = "center";
          cx.font = "14px sans-serif";
          cx.fillText(
            "今日 " + app.backups.overview().today + " 字",
            80,
            107,
            108,
          );
        }}
      />
    </View>
  );
}
export function Panes(p: Props) {
  const app = p.app;
  const m = app.panes;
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
          run={() => m.show("pet", () => <Companion app={app} />)}
        />
        <Action label="小号桌宠" run={() => m.resize(130)} />
        <Action label="大号桌宠" run={() => m.resize(200)} />
        <Action label="隐藏桌宠" run={() => m.close("pet")} />
      </View>
      <Text class="dark:text-white">{m.message()}</Text>
    </View>
  );
}
