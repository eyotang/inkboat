import {
  Canvas,
  Image,
  Text,
  View,
  cleanup,
  computed,
  effect,
  reduceMotion,
  signal,
  windowSize,
} from "nsh";
import { Button } from "nsh/base";
import {
  characters,
  expressions,
  petFrame,
  type PetNotice,
} from "../core/pets";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { activatePet } from "../state/petFeedback";

type Props = { app: ApplicationState };
function PetSprite(p: Props & { greet: () => void; label: string }) {
  const pet = p.app.panes.pet;
  const side = () => pet.prefs().size + 34;
  const character = computed(() => pet.prefs().character);
  const state = computed(() => pet.notice().state);
  const calm = computed(
    () => p.app.desk.focus() || pet.prefs().reducedMotion || reduceMotion(),
  );
  const current = signal(petFrame(character(), state(), 0, calm()));
  const sheet = () => pet.assets()![character()].sheet;
  effect(() => {
    const id = character(),
      expression = state(),
      still = calm();
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function draw() {
      const item = petFrame(id, expression, Date.now() - start, still);
      current.set(item);
      if (item.next) timer = setTimeout(draw, item.next);
    }
    draw();
    return () => clearTimeout(timer);
  });
  const pixel = () => (current().ratio * side()) / 320;
  return (
    <View
      class="absolute"
      style={{
        left: 15,
        bottom: 4,
        width: side(),
        height: side(),
        pointerEvents: "box-none",
      }}
    >
      {character() === "robot" ? (
        <View
          class="absolute overflow-hidden"
          style={{
            pointerEvents: "none",
            left: (current().x * side()) / 320,
            top: (current().y * side()) / 320,
            width: (current().width * side()) / 320,
            height: (current().height * side()) / 320,
          }}
        >
          <Image
            src={sheet()}
            class="absolute"
            style={{
              imageRendering: "pixelated",
              left: -current().frame[0] * pixel(),
              top: -current().frame[1] * pixel(),
              width: sheet().size.width * pixel(),
              height: sheet().size.height * pixel(),
            }}
          />
        </View>
      ) : (
        <Canvas
          class="flex-1"
          style={{ pointerEvents: "none" }}
          draw={(cx, size) => {
            const { frame, x, y, width, height, ratio } = current();
            cx.scale(size.width / 320, size.height / 320);
            if (frame.length === 8) {
              cx.beginPath();
              cx.moveTo(x + frame[4] * ratio, y);
              cx.lineTo(x + frame[6] * ratio, y);
              cx.lineTo(x + frame[7] * ratio, y + height);
              cx.lineTo(x + frame[5] * ratio, y + height);
              cx.closePath();
              cx.clip();
            }
            cx.drawImage(
              sheet(),
              frame[0],
              frame[1],
              frame[2],
              frame[3],
              x,
              y,
              width,
              height,
            );
          }}
        />
      )}
      <View
        class="absolute items-center justify-center"
        style={{
          left: (current().x * side()) / 320,
          top: (current().y * side()) / 320,
          width: (current().width * side()) / 320,
          height: (current().height * side()) / 320,
        }}
      >
        <View
          class="absolute inset-0"
          desktop={{ windowDrag: true }}
          onMouseUp={(e) => {
            if (e.button === "left") p.greet();
          }}
        />
        <Button
          testID="petSprite"
          desktop={{ windowDrag: false }}
          accessibilityLabel={p.label}
          style={{ width: side() * 0.3, height: side() * 0.3 }}
          onPress={() => p.greet()}
        />
      </View>
    </View>
  );
}

export function Companion(p: Props) {
  const { app } = p;
  const pet = app.panes.pet,
    { prefs, notice } = pet;
  const menu = signal<{ x: number; y: number } | null>(null);
  const greeting = signal("");
  const name = () => characters.find((c) => c.id === prefs().character)?.name;
  const colors = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const bubble = () =>
    prefs().bubbles &&
    (notice().message || greeting()) &&
    (!app.desk.focus() || notice().state === "error");
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(timer));
  function activate(target: PetNotice["target"]) {
    menu.set(null);
    activatePet(app, target);
  }
  function greet() {
    if (menu()) {
      menu.set(null);
      return;
    }
    if (notice().target) {
      activate(notice().target);
      return;
    }
    clearTimeout(timer);
    greeting.set("我在这里，陪你慢慢写。");
    timer = setTimeout(() => greeting.set(""), 2500);
  }
  return (
    <View
      class="flex-1"
      style={{ pointerEvents: "box-none" }}
      onContextMenu={(e) =>
        menu.set({
          x: Math.max(8, Math.min(e.position.x, windowSize().width - 156)),
          y: Math.max(8, Math.min(e.position.y, windowSize().height - 120)),
        })
      }
    >
      <PetSprite
        app={app}
        greet={greet}
        label={name() + "，" + expressions[notice().state].title}
      />
      {bubble() ? (
        <Button
          testID="petBubble"
          class={"absolute rounded-lg border px-3 py-2.5" + feedback}
          style={{
            left: 12,
            right: 12,
            top: 10,
            backgroundColor: colors().surface,
            borderColor: notice().state === "error" ? "#bd524c" : "#997d6559",
          }}
          onPress={() => activate(notice().target)}
        >
          <Text class="text-xs" style={{ color: colors().ink, lineHeight: 19 }}>
            {notice().message || greeting()}
            {notice().target ? (
              <Text
                class="text-[11px]"
                style={{ color: dark() ? "#ffc9a6" : colors().accent }}
              >
                {" "}
                查看 ›
              </Text>
            ) : null}
          </Text>
        </Button>
      ) : null}
      {menu() ? (
        <View
          class="absolute rounded-md border border-[#997d6559] p-1.5"
          style={{
            width: 144,
            top: menu()!.y,
            left: menu()!.x,
            backgroundColor: colors().surface,
          }}
        >
          <Text
            class="text-xs py-1 px-2 border-b border-[#997d6533]"
            style={{ color: colors().secondary }}
          >
            {name()}
          </Text>
          <Button
            class={"p-2 rounded hover:bg-[#997d6522]" + feedback}
            onPress={() => activate("settings")}
          >
            <Text class="text-xs" style={{ color: colors().ink }}>
              桌宠设置
            </Text>
          </Button>
          <Button
            class={"p-2 rounded hover:bg-[#997d6522]" + feedback}
            onPress={() => pet.change({ enabled: false })}
          >
            <Text class="text-xs" style={{ color: colors().ink }}>
              隐藏桌宠
            </Text>
          </Button>
        </View>
      ) : null}
    </View>
  );
}
