import { interfaceFont } from "../ui/typography";
import { TopCard } from "../ui/TopPrompt";
import {
  Canvas,
  cleanup,
  createAnimatedValue,
  effect,
  fontScale,
  reduceMotion,
  ShaderEffect,
  type JSX,
  shadersAvailable,
  signal,
  Text,
  View,
  windowSize,
  type CanvasRenderingContext2D,
  type AnimatedValue,
  type ViewStyle,
} from "nsh";
import type { ApplicationState } from "../state/application";
import { Glyph } from "../ui/Glyph";
import { colors } from "./Skin";

type Challenge = ApplicationState["challenge"];
type Props = { app: ApplicationState };

// The native view filter only dims the macOS backing layer. Apply the
// source editor's contrast, luminance, 50% sepia and brightness to the
// composited surface, then sample the neighbours for a half-point blur.
// A grey input reduces the sepia matrix to its three row sums.
const aftermath = `
fn paper(uv: vec2f) -> vec4f {
  let p = sample_content(uv);
  let c = clamp(1.6 * p.rgb - vec3f(0.3), vec3f(0.0), vec3f(1.0));
  let gray = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  let ink = min(vec3f(1.0), gray * vec3f(1.1755, 1.1015, 0.9685));
  return vec4f(ink * 0.6, p.a);
}
fn shade(uv: vec2f) -> vec4f {
  let d = vec2f(0.5) / nsh.size;
  let cross = vec2f(d.x, -d.y);
  return (paper(uv+d) + paper(uv-d) + paper(uv+cross) + paper(uv-cross)) * 0.25;
}`;

// Transform the existing writing surface without unmounting the native
// editor, its selection or an open popover.
function challengeTransform(state: Challenge) {
  const time = createAnimatedValue(0);
  const inputRange = Array.from({ length: 11 }, (_, i) => i / 10);
  const channel = (outputRange: number[] | string[]) =>
    time.interpolate({ inputRange, outputRange, easing: "easeInOut" });
  const shake = [
    { translateX: channel([0, -8, 12, -15, 15, -5, 5, 12, -12, 5, 0]) },
    { translateY: channel([0, -12, 8, 5, -5, 15, -15, 12, -12, 8, 0]) },
    {
      rotate: channel(
        [0, -3, 3, -5, 4, -2, 2, -4, 4, -2, 0].map((x) => x + "deg"),
      ),
    },
  ];
  effect(() => {
    if (!state.exploded() || reduceMotion()) return;
    time.set(0);
    void time.timing(1, { duration: 800, easing: "linear" });
    return () => time.set(0);
  });
  return (): ViewStyle => {
    if (!state.exploded() || reduceMotion()) return {};
    if (state.message() === null) return { transform: shake };
    return {
      transform: [{ scale: 0.98 }, { rotate: "2deg" }],
      filter: shadersAvailable()
        ? undefined
        : "contrast(1.6) grayscale(1) sepia(0.5) brightness(0.6) blur(0.5px)",
    };
  };
}

function Countdown(p: Props) {
  const scale = () =>
    Math.min(
      fontScale(),
      (windowSize().height - 24) / 450,
      (windowSize().width - 24) / 240,
    );
  const text = (size: number, height: number) => ({
    fontFamily: interfaceFont,
    fontWeight: 700,
    fontSize: (size * scale()) / fontScale(),
    lineHeight: (height * scale()) / fontScale(),
    color: colors(p.app).danger.inverse,
    textAlign: "center" as const,
    numberOfLines: 1,
  });
  const fade = createAnimatedValue(reduceMotion() ? 1 : 0);
  if (!reduceMotion()) void fade.timing(1, { duration: 200, easing: "ease" });
  cleanup(() => {
    void fade.stop();
  });
  return (
    <View
      class="absolute inset-0 items-center justify-center"
      testID="challengeWarning"
      style={{
        opacity: fade,
        backgroundColor: "#991b1be6",
        backdropFilter: "blur(8px)",
        maskImage: "linear-gradient(#fff, #fff)",
      }}
    >
      <View
        testID="challengeIcon"
        class="items-center justify-center"
        style={{
          width: 63.6 * scale(),
          paddingRight: 3.6 * scale(),
          height: 60 * scale(),
          marginBottom: 24 * scale(),
          animationName: reduceMotion() ? undefined : "pulse",
          animationDuration: "2s",
          animationIterationCount: "infinite",
        }}
      >
        <Glyph
          name="triangleExclamation"
          color={colors(p.app).danger.inverse}
          size={60 * scale()}
        />
      </View>
      <Text
        testID="challengeTitle"
        style={{
          ...text(36, 50),
          letterSpacing: 3.6 * scale(),
          width: 237.6 * scale(),
          height: 50 * scale(),
          marginBottom: 24 * scale(),
        }}
      >
        系统即将自毁
      </Text>
      <View
        testID="challengeDigit"
        class="items-center justify-center"
        style={{ height: 200 * scale(), width: 93.8 * scale() }}
      >
        <Text
          style={{
            ...text(200, 200),
            width: 180 * scale(),
            fontWeight: 900,
            textShadow: "0 5px 15px #00000080",
          }}
        >
          {p.app.challenge.remaining()}
        </Text>
      </View>
      <View
        testID="challengeTip"
        class="items-center justify-center rounded"
        style={{
          marginTop: 40 * scale(),
          height: 52 * scale(),
          width: 208 * scale(),
          backgroundColor: "#00000033",
        }}
      >
        <Text style={{ ...text(20, 28), color: "#ffffffcc" }}>
          快写点什么！！！
        </Text>
      </View>
    </View>
  );
}

const shades = ["#ffffff", "#fef08a", "#f97316", "#dc2626", "#000000"];
function sparks(cx: CanvasRenderingContext2D, elapsed: AnimatedValue) {
  cx.translate(windowSize().width / 2, windowSize().height / 2);
  for (let i = 0; i < 60; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 100 + Math.random() * 800;
    const radius = 2.5 + Math.random() * 10;
    const t = elapsed.interpolate({
      inputRange: [0, 800 + Math.random() * 1000],
      outputRange: [0, 1],
      easing: [0.16, 1, 0.3, 1],
    });
    const alpha = t.mul(-1).add(1);
    cx.save();
    cx.globalAlpha = alpha;
    cx.translate(
      t.mul(Math.cos(angle) * distance),
      t.mul(Math.sin(angle) * distance),
    );
    cx.scale(alpha, alpha);
    const glow = cx.createRadialGradient(0, 0, 0, 0, 0, radius + 10);
    glow.addColorStop(0, "#ebb546cc");
    glow.addColorStop(1, "#ebb54600");
    cx.fillStyle = glow;
    cx.fillRect(-radius - 10, -radius - 10, radius * 2 + 20, radius * 2 + 20);
    cx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
    cx.beginPath();
    cx.arc(0, 0, radius, 0, Math.PI * 2);
    cx.fill();
    cx.restore();
  }
}

function Burst(p: Props) {
  const elapsed = createAnimatedValue(0);
  const flash = elapsed.interpolate({
    inputRange: [0, 1500],
    outputRange: [1, 0],
    easing: "easeOut",
  });
  const finished = signal(false);
  let live = true;
  void elapsed.timing(1800, { duration: 1800, easing: "linear" }).then(() => {
    if (live) finished.set(true);
  });
  cleanup(() => {
    live = false;
    void elapsed.stop();
  });
  return (
    <View class="absolute inset-0">
      {!finished() ? (
        <>
          <Canvas
            testID="challengeSparks"
            class="absolute inset-0"
            draw={(cx) => sparks(cx, elapsed)}
          />
          <View
            testID="challengeFlash"
            class="absolute inset-0"
            style={{
              opacity: flash,
              backgroundColor:
                p.app.challenge.message() === null ? "#ffffff" : "#999994",
            }}
          />
        </>
      ) : null}
    </View>
  );
}

function Reminder(p: Props) {
  const blink = createAnimatedValue(1);
  if (!reduceMotion())
    void blink.keyframes([1, 0, 1], { duration: 1000, iterations: "infinite" });
  cleanup(() => {
    void blink.stop();
  });
  const ink = () => (reduceMotion() ? colors(p.app).danger.fill : "#201d1a");
  const size = () => Math.min(48 * fontScale(), (windowSize().width - 40) / 11);
  return (
    <View class="absolute inset-0 items-center" testID="challengeReminder">
      <TopCard class="flex-row items-center">
        <Text
          testID="challengeMessage"
          style={{
            fontFamily: "Courier New",
            fontWeight: 700,
            color: ink(),
            fontSize: size() / fontScale(),
            textShadow: "2px 2px 0px #000000",
            numberOfLines: 1,
          }}
        >
          {p.app.challenge.message()}
        </Text>
        <View
          testID="challengeCursor"
          style={{
            width: 10,
            height: size(),
            backgroundColor: ink(),
            opacity: blink,
          }}
        />
      </TopCard>
    </View>
  );
}

// Keep the live message outside the composited manuscript. Otherwise a
// native layer can retain the frame captured before the first character.
export function ChallengeStage(p: Props & { children: JSX.Element }) {
  const state = p.app.challenge;
  const screen = challengeTransform(state);
  return (
    <View
      class="flex-1"
      style={screen()}
      onTouchEndCapture={state.input}
      onKeyDown={state.input}
    >
      <ShaderEffect
        class="flex-1"
        source={
          state.message() !== null && !reduceMotion() && shadersAvailable()
            ? aftermath
            : undefined
        }
      >
        {p.children}
      </ShaderEffect>
      {state.remaining() >= 0 ? (
        <View
          class="absolute inset-0"
          testID="challengeLayer"
          focusable={false}
          onPress={state.input}
        >
          {state.warning() ? <Countdown app={p.app} /> : null}
          {state.exploded() && !reduceMotion() ? <Burst app={p.app} /> : null}
          {state.message() !== null ? <Reminder app={p.app} /> : null}
        </View>
      ) : null}
    </View>
  );
}
