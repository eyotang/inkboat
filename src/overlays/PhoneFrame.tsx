import { interfaceFont } from "../ui/typography";
import { View, Text, Canvas, signal, cleanup } from "nsh";
import { Glyph } from "../ui/Glyph";
import { dark } from "../ui/Action";

export const screens = {
  刘海屏: { width: 118, height: 28, status: 36, inset: 22, top: 0 },
  灵动岛: { width: 92, height: 26, status: 40, inset: 20, top: 10 },
  挖孔屏: { width: 16, height: 16, status: 38, inset: 20, top: 10 },
};
export type Shape = keyof typeof screens;

// The clock is independent of the chapter and follows minute boundaries.
export function PhoneStatus(p: { shape: Shape; color: string }) {
  const time = signal("");
  let timer: number;
  function tick() {
    const now = new Date();
    time.set(
      [now.getHours(), now.getMinutes()]
        .map((n) => String(n).padStart(2, "0"))
        .join(":"),
    );
    timer = setTimeout(
      tick,
      60000 - now.getSeconds() * 1000 - now.getMilliseconds(),
    );
  }
  tick();
  cleanup(() => clearTimeout(timer));
  const shape = () => screens[p.shape];
  return (
    <View
      testID="phoneStatus"
      class="flex-row items-center justify-between shrink-0"
      style={{ height: shape().status, paddingHorizontal: shape().inset }}
    >
      <Text style={{ fontSize: 11, fontFamily: interfaceFont, color: p.color }}>
        {time()}
      </Text>
      <View class="flex-row items-center gap-[6px]">
        <Glyph name="signal" size={13} color={p.color} />
        <Canvas
          style={{ width: 13, height: 10 }}
          draw={(ctx) => {
            ctx.fillStyle = p.color;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.roundRect(0.7, 2, 10.5, 6, 1.2);
            ctx.stroke();
            ctx.fillRect(2, 3.25, 6, 3.5);
            ctx.fillRect(12, 3.75, 1, 2.5);
          }}
        />
      </View>
      <View
        testID="phoneCutout"
        class="absolute"
        style={{
          left: "50%",
          marginLeft: -shape().width / 2,
          top: shape().top,
          width: shape().width,
          height: shape().height,
          backgroundColor: dark() ? "#050506" : "#17181d",
          borderTopLeftRadius: p.shape === "刘海屏" ? 0 : 13,
          borderTopRightRadius: p.shape === "刘海屏" ? 0 : 13,
          borderBottomLeftRadius: 18,
          borderBottomRightRadius: 18,
          boxShadow:
            p.shape === "挖孔屏"
              ? "inset 0px 0px 0px 4px #0f1116"
              : "0px 1px 0px #ffffff14",
        }}
      >
        {p.shape === "刘海屏" ? (
          <>
            <View class="absolute left-10 bottom-[9px] w-[38px] h-1 rounded-full bg-[#3b3d45]" />
            <View class="absolute right-[22px] bottom-[7px] size-[7px] rounded-full bg-[#242833] border-2 border-[#111318]" />
          </>
        ) : p.shape === "灵动岛" ? (
          <>
            <View class="absolute left-[15px] top-2 w-[43px] h-1 rounded-full bg-[#2d3038]" />
            <View class="absolute right-[14px] top-[7px] size-[10px] rounded-full bg-[#262b38] border-2 border-[#0f1116]" />
          </>
        ) : (
          <>
            <View class="absolute left-[5px] top-[5px] size-[6px] rounded-full bg-[#252b38]" />
            <View class="absolute left-[5px] top-1 size-[3px] rounded-full bg-[#ffffff2e]" />
          </>
        )}
      </View>
    </View>
  );
}

export function ScreenIcon(p: { shape: Shape; color: string }) {
  return p.shape === "挖孔屏" ? (
    <View
      class="size-[11px] rounded-full border-2 items-center justify-center"
      style={{ borderColor: p.color }}
    >
      <View
        class="size-[4px] rounded-full"
        style={{ backgroundColor: p.color }}
      />
    </View>
  ) : (
    <View class="w-[11px] gap-[2px]">
      <View class="h-[2px] rounded-full" style={{ backgroundColor: p.color }} />
      {p.shape === "刘海屏" ? (
        <View
          class="h-[2px] rounded-full"
          style={{ backgroundColor: p.color }}
        />
      ) : null}
    </View>
  );
}
