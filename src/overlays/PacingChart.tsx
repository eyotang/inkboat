import { Canvas, Text, View, signal } from "nsh";
import type { Point, indexProfile } from "../core/indexPacing";
import { dark } from "../ui/Action";
import { subtle } from "./StudySource";
type Profile = ReturnType<typeof indexProfile>;
export function hookLabel(p?: Point) {
  if (!p) return "—";
  if (!p.card) return "未索引";
  const h = p.card.endHook;
  return h ? h.type + (h.strength ? "·" + h.strength : "") : "无";
}
export function peakLabel(p?: Point) {
  return !p ? "—" : p.card ? String(p.card.payoffPeak) : "未索引";
}
function caption(p?: Point) {
  if (!p) return "—";
  if (!p.card) return p.title + " · 未索引";
  return (
    p.title +
    " · 峰值 " +
    p.card.payoffPeak +
    " · " +
    (p.card.payoffTypes.join("、") || "无爽点") +
    " · 章末钩 " +
    hookLabel(p)
  );
}
export function PacingChart(p: {
  primary: Profile;
  reference?: Profile;
  title: string;
}) {
  const width = signal(0),
    pointer = signal<number | null>(null);
  const total = () =>
    Math.max(p.primary.points.length, p.reference?.points.length ?? 0);
  const index = () => {
    const x = pointer();
    if (x === null || width() <= 52) return -1;
    const i = Math.floor(((x - 36) / (width() - 52)) * total());
    return i >= 0 && i < total() ? i : -1;
  };
  const hint = () => {
    const i = index();
    if (i < 0)
      return p.reference
        ? "按目录序号对齐，未索引处断开。"
        : "底线短标表示零爽点，未索引处留空。移到图上可查看章节。";
    return (
      "第 " +
      (i + 1) +
      " 章　" +
      (p.reference ? "我的书 · " : "") +
      caption(p.primary.points[i]) +
      (p.reference ? "　对标 · " + caption(p.reference.points[i]) : "")
    );
  };
  const accent = () => (dark() ? "#efa58c" : "#7a3028"),
    context = () => (dark() ? "#cdc3b7" : "#655e56");
  return (
    <View>
      {p.reference ? (
        <View class="flex-row flex-wrap gap-4">
          <Text class={subtle}>┄┄ 对标《{p.title}》</Text>
          <Text class="text-xs" style={{ color: accent() }}>
            ━━ 我的书
          </Text>
        </View>
      ) : null}
      <View
        testID={p.reference ? "comparePacingChart" : "indexPacingChart"}
        accessibilityLabel={
          p.reference
            ? "我的作品与对标书逐章爽点强度对比"
            : "《" +
              p.title +
              "》逐章爽点强度，共 " +
              p.primary.summary.indexedChapters +
              " 章有章节卡"
        }
        style={{ height: p.reference ? 202 : 220 }}
        onLayout={(e) => width.set(e.bounds.size.width)}
        onMouseMove={(e) => pointer.set(e.position.x)}
        onMouseLeave={() => pointer.set(null)}
      >
        <Canvas
          class="absolute inset-0"
          style={{ pointerEvents: "none" }}
          draw={(cx, size) => {
            const n = total(),
              dx = (size.width - 52) / Math.max(n, 1),
              bottom = size.height - 28;
            if (dx <= 0) return;
            const x = (i: number) => 36 + dx * (i + 0.5),
              y = (v: number) => bottom - (Math.min(5, v) * (bottom - 25)) / 5;
            cx.font = "11px sans-serif";
            cx.textAlign = "center";
            cx.fillStyle = context();
            cx.strokeStyle = dark() ? "#ffffff23" : "#33291c20";
            cx.lineWidth = 1;
            cx.setLineDash([]);
            for (let i = 0; i <= 5; i++) {
              cx.fillText(String(i), 20, y(i) + 4, 20);
              cx.beginPath();
              cx.moveTo(36, y(i));
              cx.lineTo(size.width - 16, y(i));
              cx.stroke();
            }
            for (let i = 0; i < n; i += Math.max(1, Math.ceil(58 / dx)))
              cx.fillText("第" + (i + 1) + "章", x(i), bottom + 19, 56);
            if (index() >= 0) {
              cx.fillStyle = accent() + "14";
              cx.fillRect(
                x(index()) - dx / 2,
                24,
                Math.max(1, dx),
                bottom - 24,
              );
            }
            function series(profile: Profile, ref: boolean) {
              const color = ref ? context() : accent();
              cx.strokeStyle = color;
              cx.fillStyle = color;
              cx.lineWidth = 2;
              cx.setLineDash(ref ? [5, 4] : []);
              let linked = false;
              cx.beginPath();
              profile.points.forEach(({ card: c }, i) => {
                if (!c) {
                  linked = false;
                  return;
                }
                const top = y(c.payoffPeak);
                if (p.reference) {
                  if (linked) cx.lineTo(x(i), top);
                  else cx.moveTo(x(i), top);
                  linked = true;
                } else {
                  const w = Math.max(1, Math.min(24, dx * 0.65));
                  cx.fillRect(x(i) - w / 2, top, w, Math.max(2, bottom - top));
                }
              });
              if (!p.reference) return;
              cx.stroke();
              cx.setLineDash([]);
              cx.strokeStyle = dark() ? "#24221f" : "#f8f6f0";
              profile.points.forEach(({ card: c }, i) => {
                if (
                  !c ||
                  (dx < 7 &&
                    i !== index() &&
                    profile.points[i - 1]?.card &&
                    profile.points[i + 1]?.card)
                )
                  return;
                cx.beginPath();
                cx.arc(
                  x(i),
                  y(c.payoffPeak),
                  i === index() ? 5 : 3.6,
                  0,
                  Math.PI * 2,
                );
                cx.fill();
                cx.stroke();
              });
            }
            if (p.reference) series(p.reference, true);
            series(p.primary, false);
          }}
        />
      </View>
      <Text class={subtle}>{hint()}</Text>
    </View>
  );
}
