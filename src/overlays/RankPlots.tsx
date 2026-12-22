import { Canvas, Text, View, signal, computed } from "nsh";
import { Button } from "nsh/base";
import { dark } from "../ui/Action";
import { chartStep } from "../core/statistics";
import type { TrendLine } from "../core/rankAnalysis";
import type { distribution } from "../core/charts";

const ink = () => (dark() ? "#e3d7c7" : "#655e56");
const hint = "text-xs text-[#655e56] dark:text-[#ded4c4]";
const tooltip =
  "absolute top-1 self-center px-3 py-1 gap-1 rounded-lg shadow border border-[#9f938445] bg-[#fffdf8] dark:bg-[#38342f]";
export function CategoryPlot(p: { items: ReturnType<typeof distribution> }) {
  const pointer = signal(-1);
  const stride = () => 210 / Math.max(1, p.items.length);
  const hover = () => p.items[Math.floor((pointer() - 4) / stride())];
  return (
    <View
      testID="rankCategories"
      style={{ height: 240 }}
      onMouseMove={(e) => pointer.set(e.position.y)}
      onMouseLeave={() => pointer.set(-1)}
    >
      <Canvas
        class="absolute inset-0"
        style={{ pointerEvents: "none" }}
        draw={(cx, size) => {
          const step = chartStep(p.items[0]?.count || 1);
          const left = Math.min(
              108,
              Math.max(
                50,
                ...p.items.map((item) => item.name.length * 12 + 10),
              ),
            ),
            right = 18;
          const unit = Math.max(1, size.width - left - right) / (4 * step);
          cx.font = "11px sans-serif";
          cx.fillStyle = ink();
          cx.strokeStyle = ink() + "36";
          cx.setLineDash([4, 4]);
          cx.textAlign = "center";
          for (let i = 0; i <= 4; i++) {
            const x = left + i * step * unit;
            cx.beginPath();
            cx.moveTo(x, 4);
            cx.lineTo(x, 214);
            cx.stroke();
            cx.fillText(String(i * step), x, 232, 36);
          }
          cx.setLineDash([]);
          cx.textAlign = "right";
          p.items.forEach((item, i) => {
            const y = 4 + (i + 0.5) * stride();
            if (hover() === item) {
              cx.fillStyle = ink() + "12";
              cx.fillRect(
                left,
                y - stride() / 2,
                size.width - left - right,
                stride(),
              );
            }
            cx.fillStyle = ink();
            cx.fillText(item.name, left - 8, y + 4, left - 8);
            const w = item.count * unit;
            const grad = cx.createLinearGradient(left, 0, left + w, 0);
            grad.addColorStop(0, dark() ? "#e7a55d36" : "#92400e2e");
            grad.addColorStop(1, dark() ? "#e7a55dda" : "#92400ed9");
            cx.fillStyle = grad;
            cx.beginPath();
            cx.roundRect(left, y - 6, w, 12, Math.min(6, w / 2));
            cx.fill();
          });
        }}
      />
      {hover() ? (
        <View class={tooltip} style={{ pointerEvents: "none" }}>
          <Text class={hint}>
            {hover().name} · {hover().count} 本 · {hover().percent}%
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function RankPlot(p: {
  data: { dates: string[]; lines: TrendLine[] };
  inverse?: boolean;
}) {
  const hidden = signal<string[]>([]),
    pointer = signal(-1),
    width = signal(0);
  const visible = (name: string) => !hidden().includes(name);
  const color = (i: number) =>
    (dark()
      ? ["#ee9882", "#eee0c8", "#b9b7d9", "#ecc072", "#86bc9b", "#bdb8b1"]
      : ["#7a3028", "#241f1b", "#655e56", "#9a6b2f", "#4c6a52", "#5f6260"])[
      p.inverse ? [1, 0, 3, 4, 5][i] : i
    ];
  const left = 32,
    right = 20;
  const step = computed(() =>
    chartStep(
      Math.max(
        1,
        ...p.data.lines.flatMap((line) =>
          visible(line.name) ? line.values.map((n) => n ?? 0) : [],
        ),
      ),
    ),
  );
  const index = () =>
    pointer() < 0
      ? -1
      : Math.max(
          0,
          Math.min(
            p.data.dates.length - 1,
            Math.round(
              ((pointer() - left) * (p.data.dates.length - 1)) /
                Math.max(1, width() - left - right),
            ),
          ),
        );
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap gap-2 justify-center">
        {p.data.lines.map((line, i) => (
          <Button
            testID={(p.inverse ? "bookLegend" : "tagLegend") + i}
            accessibilityLabel={line.name}
            class="flex-row gap-1 items-center"
            style={{ opacity: visible(line.name) ? 1 : 0.4 }}
            onPress={() =>
              hidden.set(
                visible(line.name)
                  ? [...hidden(), line.name]
                  : hidden().filter((n) => n !== line.name),
              )
            }
          >
            <View class="w-4 h-0.5" style={{ backgroundColor: color(i) }} />
            <Text class={"line-clamp-1 " + hint} style={{ maxWidth: 140 }}>
              {line.name}
            </Text>
          </Button>
        ))}
      </View>
      <View
        testID={p.inverse ? "bookPlot" : "tagPlot"}
        style={{ height: 210 }}
        onLayout={(e) => width.set(e.bounds.size.width)}
        onMouseMove={(e) => pointer.set(e.position.x)}
        onMouseLeave={() => pointer.set(-1)}
      >
        <Canvas
          class="absolute inset-0"
          style={{ pointerEvents: "none" }}
          draw={(cx, size) => {
            const top = 10,
              bottom = size.height - 25;
            const dx =
              Math.max(1, size.width - left - right) /
              Math.max(1, p.data.dates.length - 1);
            const x = (i: number) => left + i * dx;
            const y = (n: number) =>
              (p.inverse ? top : bottom) +
              ((p.inverse ? 1 : -1) * n * (bottom - top)) / (step() * 4);
            cx.font = "10px sans-serif";
            cx.textAlign = "right";
            cx.fillStyle = ink();
            cx.strokeStyle = ink() + "38";
            cx.setLineDash([4, 4]);
            for (let i = 0; i <= 4; i++) {
              const n = i * step();
              cx.fillText(String(n), left - 6, y(n) + 3, left - 6);
              cx.beginPath();
              cx.moveTo(left, y(n));
              cx.lineTo(size.width - right, y(n));
              cx.stroke();
            }
            cx.setLineDash([]);
            cx.textAlign = "center";
            const every = Math.ceil(40 / dx);
            p.data.dates.forEach((date, i) => {
              if ((p.data.dates.length - 1 - i) % every === 0)
                cx.fillText(date.slice(5), x(i), bottom + 17, 39);
            });
            if (index() >= 0) {
              cx.beginPath();
              cx.strokeStyle = ink() + "88";
              cx.moveTo(x(index()), top);
              cx.lineTo(x(index()), bottom);
              cx.stroke();
            }
            p.data.lines.forEach(({ name, values }, i) => {
              if (!visible(name)) return;
              cx.lineWidth = 2;
              cx.strokeStyle = color(i);
              cx.fillStyle = color(i);
              values.forEach((v, j) => {
                if (v === null) return;
                const prev = values[j - 1];
                if (prev == null) {
                  cx.beginPath();
                  cx.moveTo(x(j), y(v));
                } else {
                  const mid = x(j) - dx / 2;
                  cx.bezierCurveTo(mid, y(prev), mid, y(v), x(j), y(v));
                }
                if (values[j + 1] == null) cx.stroke();
              });
              values.forEach((v, j) => {
                if (
                  v == null ||
                  (p.inverse &&
                    index() !== j &&
                    (values[j - 1] != null || values[j + 1] != null))
                )
                  return;
                cx.beginPath();
                cx.arc(x(j), y(v), index() === j ? 4 : 2, 0, Math.PI * 2);
                cx.fill();
              });
            });
          }}
        />
        {index() >= 0 ? (
          <View class={tooltip} style={{ pointerEvents: "none" }}>
            <Text class={hint}>{p.data.dates[index()]}</Text>
            {p.data.lines.map((line, i) =>
              visible(line.name) ? (
                <Text class="text-xs line-clamp-1" style={{ color: color(i) }}>
                  {line.name}　{line.values[index()] ?? "—"}
                </Text>
              ) : null,
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}
