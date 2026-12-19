import { Canvas, View, Text } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { diagram } from "../core/relations";
export function Relations(p: { app: ApplicationState }) {
  const r = p.app.relations,
    m = p.app.cards;
  const indexed=()=>m.kind()==="时间线" && r.nodes().some(c=>Array.from(c.title).length>14 || /[\r\n]/.test(c.title));
  return (
    <View class="gap-2">
      {r.title() && !m.removed() ? (
        <Action label={r.active() ? "收起关系图" : r.title()} run={r.toggle} />
      ) : null}
      {r.active() && !m.removed() ? (
        <View class="gap-2">
          {m.kind()==="时间线"?<Action label={r.chronological()?"按卡片顺序查看":"按日期查看关系图"} run={()=>r.byDate.set(!r.byDate())}/>:null}
          <Text class="dark:text-[#faf7ef]">
            由「{m.active()?.title}」出发 · {r.chronological()?"按日期排列，切回卡片顺序可拖动":"拖到另一节点交换位置及卡片顺序"}
          </Text>
          <View
            class="bg-[#f1eee4]"
            style={{ height: diagram(r.nodes()).height }}
          >
            <Canvas
              testID="relations"
              class="absolute inset-0"
              draw={(cx, size) => {
                cx.strokeStyle = "#577d73";
                cx.lineWidth = 1.5;
                cx.fillStyle = "#244e43";
                cx.font = "12px sans-serif";
                cx.textAlign = "center";
                for (const { from, to, label } of diagram(r.nodes()).edges) {
                  const x = from.x * size.width,
                    y = from.y,
                    X = to.x * size.width,
                    Y = to.y;
                  const angle = Math.atan2(Y - y, X - x),
                    a = (x + X) / 2,
                    b = (y + Y) / 2;
                  cx.beginPath();
                  cx.moveTo(x, y);
                  cx.lineTo(X, Y);
                  for (const t of [-0.55, 0.55]) {
                    cx.moveTo(a, b);
                    cx.lineTo(
                      a - 9 * Math.cos(angle + t),
                      b - 9 * Math.sin(angle + t),
                    );
                  }
                  cx.stroke();
                  cx.fillText(label, x===X ? a+38 : a, b-8, 68);
                }
              }}
            />
            {r.nodes().map((card, i) => (
              <View
                testID={"node-" + i}
                dragValue={r.payload(i)}
                onDrop={(e) => r.swap(card, e.value)}
                style={{
                  position: "absolute",
                  left: i % 2 ? "60%" : "8%",
                  width: "32%",
                  top: Math.floor(i / 2) * 84 + (m.kind()==="时间线"?5:12),
                  height: m.kind()==="时间线"?46:32,
                  justifyContent:"center",
                  backgroundColor: m.active() === card ? "#206353" : "#536869",
                }}
              >
                <Text class="text-white p-1">
                  {indexed()? "事件 "+(i+1)+" · "+Array.from(card.title.trim()).slice(-4).join("") : m.kind()==="时间线" ? (card.title||"未命名") : Array.from(card.title || "未命名")
                    .slice(0, 7)
                    .join("")}
                </Text>
              </View>
            ))}
          </View>
          {indexed()?<View class="gap-2">
            {r.nodes().map((card,i)=><View>
              <Text class="dark:text-white">事件 {i+1} · {card.title||"未命名"}</Text>
              {(card.links??[]).map(link=>{
                const end=r.nodes().findIndex(other=>other.node===link.to);
                return end<0?null:<Text class="dark:text-white">事件 {i+1} → 事件 {end+1} · {link.label}</Text>;
              })}
            </View>)}
          </View>:null}
          <Input
            testID="relationLabel"
            placeholder="关系或转折"
            value={r.label()}
            onChange={(e) => r.label.set(e.value)}
          />
          {r.targets().map((t) => (
            <Action
              label={
                r.linked(m.active()!, t)
                  ? "断开 · " +
                    r.linked(m.active()!, t)?.label +
                    " → " +
                    (m.labels().get(t)??t.title)
                  : "连接 → " + (m.labels().get(t)??t.title)
              }
              run={() => r.link(t)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
