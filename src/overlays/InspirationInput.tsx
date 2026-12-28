import {noteInput,dropTip} from "../core/sparkDrop";
import { interfaceFont } from "../ui/typography";
import {
  cleanup,
  computed,
  effect,
  keymap,
  signal,
  Text,
  View,
  Scroll,
  type InputRef,
} from "nsh";
import { Input, Button, type InputProps } from "nsh/base";
import { tagTrigger } from "../core/inspiration";
import { feedback } from "../ui/Action";

type Props = {
  value: () => string;
  change: (value: string) => void;
  tags: () => string[];
  limit: number;
  compose: (value: boolean) => void;
  focus?: () => void;
  blur?: () => void;
  attach?: (input: InputRef) => void;
  input: InputProps;
  home?: boolean;
  rejectPath:(notice:string)=>void;
};

export function InspirationInput(p: Props) {
  const active = signal(false),
    composing = signal(false),
    hidden = signal(false);
  const cursor = signal({ start: 0, end: 0 }),
    point = signal({ x: 8, y: 36 }),
    width = signal(260);
  const selected = signal(0);
  let ref: InputRef | undefined;
  cleanup(() => {
    if (composing()) p.compose(false);
  });
  const trigger = computed(() => {
    if (!active() || hidden() || composing()) return null;
    const { start, end } = cursor();
    return tagTrigger(p.value(), start, end);
  });
  const options = computed(() => {
    const t = trigger();
    return t
      ? p
          .tags()
          .filter((s) => s && !/[#\s]/u.test(s) && s.toLowerCase().includes(t.query.toLowerCase()))
      : [];
  });
  const index = () => Math.min(selected(), Math.max(0, options().length - 1));
  function move(step: number) {
    const n = options().length;
    if (n) selected.set((index() + step + n) % n);
  }
  function apply(option?: string) {
    const t = trigger();
    if (!t) return;
    const tag = option || t.query;
    if (!tag) {
      hidden.set(true);
      return;
    }
    const text = p.value(),
      prefix = text.slice(0, t.from) + "#" + tag + " ";
    const next = prefix + text.slice(t.to);
    if (next.length > p.limit) return;
    hidden.set(true);
    p.change(next);
    ref?.focus();
    ref?.setSelection(prefix.length);
  }
  effect(() => {
    if (!trigger()) return;
    return keymap.bind(
      {
        down: () => move(1),
        up: () => move(-1),
        enter: () => apply(options()[index()]),
        escape: () => hidden.set(true),
      },
      { when: "always", overFocused: true },
    );
  });
  const offset = () => Math.max(0, index() - 4);
  const label = computed(() =>
    p.home && !active() ? p.value().match(/^#([^\s#]+) (.+)$/u) : null,
  );
  return (
    <View
      class={p.home ? "relative grow" : "relative"}
      style={{ zIndex: trigger() ? 12 : 0 }}
      onLayout={(e) => width.set(e.bounds.size.width)}
      onFileDrop={()=>p.rejectPath(dropTip)}
      onFocusIn={() => {
        active.set(true);
        p.focus?.();
      }}
      onFocusOut={() => {
        active.set(false);
        p.blur?.();
      }}
    >
      <Input
        {...p.input}
        style={{ ...p.input.style, ...(label() ? { color: "#00000000" } : {}) }}
        multiline
        maxLength={p.limit}
        ref={(r) => {
          ref = r;
          p.attach?.(r);
        }}
        onCaretMove={(e) =>
          point.set({
            x: e.bounds.origin.x,
            y: e.bounds.origin.y + e.bounds.size.height + 3,
          })
        }
        onSelectionChange={(e) => {
          cursor.set({ start: e.start, end: e.end });
        }}
        onCompositionChange={(e) => {
          composing.set(e.composing);
          p.compose(e.composing);
        }}
        value={p.value()}
        onChange={(e) => {
          hidden.set(false);
          selected.set(0);
          noteInput(p.value(),e.value,p.change,p.rejectPath);
        }}
      />
      {label() ? (
        <View
          class="absolute left-[17px] right-[17px] top-[15px] bottom-1 overflow-hidden flex-row gap-1.5 items-start"
          accessible={false}
          style={{ pointerEvents: "none" }}
        >
          <Text
            class="text-xs font-bold px-1.5 rounded-md border border-[#7a30284c] bg-[#7a302829] text-[#7a3028] dark:text-[#edb5a8] line-clamp-1"
            style={{
              fontFamily: interfaceFont,
              lineHeight: 19,
              maxWidth: width() * 0.5,
            }}
          >
            {"#" + label()?.[1]}
          </Text>
          <Text
            class="flex-1 text-xs text-[#241f1b] dark:text-[#f8f5ef]"
            style={{ fontFamily: interfaceFont, lineHeight: 19.2 }}
          >
            {label()?.[2]}
          </Text>
        </View>
      ) : null}
      {trigger() ? (
        <View
          testID="noteTagMenu"
          class="absolute p-2 gap-1.5 rounded-xl shadow-lg border border-[#ddd9d1] bg-[#fffefa] dark:bg-[#38332e] dark:border-[#625d54]"
          style={{
            width: Math.min(220, width() - 16),
            left: Math.max(8, Math.min(point().x, width() - 228)),
            top: point().y,
          }}
        >
          <View class="flex-row items-center justify-between">
            <Text class="text-[11px] text-[#655e56] dark:text-[#cbc1b5]">
              标签
            </Text>
            <Text class="text-[11px] text-[#655e56] dark:text-[#cbc1b5]">
              回车确认
            </Text>
          </View>
          {options().length ? (
            <Scroll style={{ maxHeight: 180 }}>
              <View class="gap-1">
                {options()
                  .slice(offset())
                  .map((tag, i) => (
                    <Button
                      focusable={false}
                      class={
                        "h-[30px] flex-row items-center rounded-lg px-2 gap-1.5 hover:bg-[#7a30281f] " +
                        (i + offset() === index() ? "bg-[#7a30281f]" : "") +
                        feedback
                      }
                      accessibilityLabel={"补全标签" + tag}
                      selected={i + offset() === index()}
                      onPress={() => apply(tag)}
                    >
                      <Text class="text-xs text-[#7a3028] dark:text-[#f7b3a5] font-bold">
                        #
                      </Text>
                      <Text class="flex-1 text-xs line-clamp-1 text-[#241f1b] dark:text-[#f8f5ef]">
                        {tag}
                      </Text>
                    </Button>
                  ))}
              </View>
            </Scroll>
          ) : (
            <Text class="text-xs text-[#655e56] dark:text-[#cbc1b5] px-1.5 py-[7px]">
              暂无历史标签，回车创建
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
