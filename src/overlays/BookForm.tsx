import { ToastHost } from "./ToastHost";
import { interfaceFont } from "../ui/typography";
import { isRemote } from "../core/providers";
import {
  View,
  Text,
  Image,
  signal,
  Scroll,
  windowSize,
  keymap,
  cleanup,
} from "nsh";
import { Button, Input, Select, Dialog } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import { Field } from "../ui/Field";
import type { ApplicationState } from "../state/application";
import { platforms, audiences, categories } from "../core/bookProfile";
import { BookIcon, bookShadow, inkSheen } from "./BookArt";
import { themes } from "../core/skin";

const heading = "text-xs font-bold text-[#64594e] dark:text-[#ebe4d8]";
const body = "text-sm text-[#493f35] dark:text-[#ebe4d8]";
const serif = { fontFamily: interfaceFont };
const dot = { male: "#5e6464", female: "#db2777", pub: "#4c6b50" };
const platformDot = {
  起点: "#aa452f",
  番茄: "#a16e25",
  晋江: dot.pub,
  七猫: "#fcd34d",
  飞卢: dot.male,
  长佩: dot.female,
  盐选: dot.male,
  其他: "#655e56",
};
const panelLine = "border-[#998e7840]";
const option =
  "border-[#bfb6ab] dark:border-[#695e50] bg-[#faf8f288] dark:bg-[#292723] hover:bg-[#fdfbf7] dark:hover:bg-[#3c382f]";
const field =
  "border border-[#bfb6ab] dark:border-[#766958] bg-[#fffefa] dark:bg-[#292722]";

export function BookForm(p: { app: ApplicationState }) {
  const app = p.app,
    form = app.catalog.form,
    d = form.draft;
  const drawing = signal(false),
    description = signal("");
  app.toast.bind("bookFormNotice", () => form.busy() ? "" : form.message());
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const accent = () => (dark() ? "#ffc1aa" : theme().accent);
  const wide = () => windowSize().width > 720;
  const customPlatform = () =>
    !platforms.some(([value]) => d().platform === value);
  const viewpoints = ["第一人称", "第三人称"];
  const remove = (i: number) =>
    form.update({ tags: d().tags.filter((_, index) => index !== i) });
  const focused = signal(false);
  const expanded = signal("");
  cleanup(
    keymap.bind(
      {
        escape: () => {
          if (expanded()) expanded.set("");
          else if (form.request()) form.request.set(null);
          else form.cancel();
        },
      },
      { when: "always", overFocused: true },
    ),
  );
  function submit() {
    const creating = !form.owner();
    const saved = form.save(() =>
      app.toast.show("bookSaved", "修改成功", "success"),
    );
    if (!saved || !creating) return;
    if (app.palette.visible()) app.palette.toggle();
    app.desk.focus.set(false);
    app.navigation.typesetting.set(null);
    app.navigation.enter();
  }
  const choice = (
    label: string,
    selected: boolean,
    run: () => void,
    color?: string,
  ) => (
    <Button
      class={
        "flex-row gap-1.5 items-center rounded-md px-3 h-[31px] border " +
        (selected ? "hover:opacity-90" : option) +
        feedback
      }
      style={
        selected
          ? {
              borderColor: theme().accent,
              backgroundColor: theme().accent,
              boxShadow: "0px 3px 8px #241f1b20",
            }
          : undefined
      }
      selected={selected}
      onPress={run}
    >
      {color ? (
        <View
          class="w-1.5 h-1.5 rounded-full"
          style={{ backgroundColor: color }}
        />
      ) : null}
      <Text
        class="text-xs"
        style={{
          ...serif,
          color: selected ? "#ffffff" : theme().secondary,
          fontWeight: selected ? "700" : "500",
        }}
      >
        {label}
      </Text>
    </Button>
  );

  const pick = (
    name: "分类" | "作品分组",
    value: string,
    items: readonly string[],
  ) => {
    const category = name === "分类";
    const label = category ? "请选择作品分类" : "未分组";
    const change = (item: string) => {
      expanded.set("");
      form.update(category ? { category: item } : { group: item });
    };
    return (
      <View class="gap-1">
        <Text class={heading} style={serif}>
          {name}
        </Text>
        <View
          testID={category ? "bookCategory" : "bookGroupChoice"}
          class={"flex-row items-center rounded " + field}
          style={{ borderColor: expanded() === name ? accent() : undefined }}
        >
          <Select
            open={expanded() === name}
            onOpenChange={(e) => expanded.set(e.open ? name : "")}
            accessibilityLabel={value || label}
            class="flex-1"
            items={items.map((item) => ({
              value: item,
              title: item || "未分组",
            }))}
            value={value || null}
            placeholder={category ? "请选择分类" : label}
            onChange={(e) => change(e.value ?? "")}
            cover={false}
            placement="bottom"
            offset={12}
            align="start"
            popupClass="px-1 py-[6px] rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] shadow-lg"
            popupStyle={
              category
                ? { minWidth: 185, maxHeight: 238 }
                : { width: 130, maxHeight: 238 }
            }
            itemClass="flex-row items-center h-9 px-5 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
            trigger={
              <View class="flex-row items-center gap-2 px-3 h-[30px]">
                <Text
                  class="flex-1 text-sm line-clamp-1"
                  style={{
                    ...serif,
                    color: value ? theme().ink : theme().secondary,
                  }}
                >
                  {value || (category ? "请选择分类" : label)}
                </Text>
                {!value ? (
                  <View
                    class="opacity-75"
                    style={{
                      transform:
                        expanded() === name ? "rotate(180deg)" : "rotate(0deg)",
                    }}
                  >
                    <BookIcon icon="arrow" size={10} />
                  </View>
                ) : null}
              </View>
            }
          />
          {value ? (
            <Button
              class={
                "absolute right-0 w-8 h-[30px] items-center justify-center rounded hover:bg-[#998e7824]" +
                feedback
              }
              accessibilityLabel={"清空" + name}
              onPress={() => change("")}
            >
              <BookIcon icon="close" size={12} />
            </Button>
          ) : null}
        </View>
      </View>
    );
  };
  return (
    <Dialog
      closeOnEscape={false}
      animation="fade"
      open={!app.remote.pending()}
      onOpenChange={(e) => {
        if (!e.open && !app.remote.pending()) form.cancel();
      }}
      backdropClass="bg-[#00000066]"
      backdropStyle={{
        backdropFilter: "blur(3px)",
        maskImage: "linear-gradient(#fff, #fff)",
      }}
      class={"m-auto rounded-lg border " + panelLine}
      style={{
        width: Math.min(920, windowSize().width - 32),
        height: Math.min(840, Math.round(windowSize().height * 0.95)),
        backgroundColor: theme().surface + (dark() ? "f3" : "ce"),
        boxShadow: bookShadow,
      }}
    >
      <View
        class={
          "flex-row items-center gap-3 px-3.5 h-[46px] border-b " + panelLine
        }
      >
        <View
          class="w-1 h-4 rounded-full"
          style={{ backgroundColor: theme().accent }}
        />
        <Text
          testID="bookFormTitle"
          class="flex-1 text-lg font-bold"
          style={{ ...serif, letterSpacing: 1.8, color: theme().ink }}
        >
          新建作品
        </Text>
        <Button
          class="rounded-full w-6 h-6 items-center justify-center hover:bg-[#998e7822] focus-visible:bg-[#998e781a] active:opacity-70"
          accessibilityLabel="关闭"
          onPress={form.cancel}
        >
          <BookIcon icon="close" size={13} />
        </Button>
      </View>
      <Scroll class="flex-1">
        <View
          class={wide() ? "flex-row gap-10 py-3 px-3.5" : "gap-6 py-3 px-3.5"}
        >
          <View class="gap-1.5 items-center">
            <Button
              class={
                "items-center justify-center rounded border border-[#a8a29e99] overflow-hidden hover:bg-[#998e7810] hover:border-[#ab5543]" +
                feedback
              }
              style={{
                width: wide() ? 160 : 180,
                height: wide() ? 240 : 270,
                borderStyle: d().cover ? "solid" : "dashed",
              }}
              disabled={form.busy()}
              onPress={() => void form.pickCover()}
            >
              {d().cover ? (
                <Image
                  src={d().cover}
                  class="absolute inset-0"
                  style={{ objectFit: "cover" }}
                />
              ) : (
                <View class="items-center gap-1">
                  <BookIcon icon="plus" size={16} />
                  <Text
                    class="text-xs"
                    style={{ ...serif, color: theme().secondary }}
                  >
                    上传封面
                  </Text>
                  <Text
                    style={{ ...serif, fontSize: 9, color: theme().secondary }}
                  >
                    建议 600×900
                  </Text>
                </View>
              )}
            </Button>
            <Button
              class={
                "flex-row items-center justify-center h-6 gap-1 opacity-80 hover:opacity-100" +
                feedback
              }
              style={{
                width: 160,
              }}
              selected={drawing()}
              onPress={() => drawing.set(!drawing())}
            >
              <BookIcon icon="wand" color={accent()} size={10} />
              <Text style={{ fontSize: 10, color: accent() }}>AI 智能绘图</Text>
            </Button>
            {d().cover ? (
              <Action
                label="移除封面"
                compact
                run={() => form.update({ cover: "" })}
              />
            ) : null}
          </View>
          <View class={wide() ? "flex-1 gap-5" : "gap-5"}>
            {drawing() ? (
              <View class="gap-2">
                <Text class={body}>
                  仅将画面描述和 512 × 768 单图参数发送至本机 127.0.0.1:7860。
                </Text>
                <Field
                  testID="bookCoverPrompt"
                  value={description()}
                  change={(v) => description.set(v)}
                  placeholder="手填画面描述"
                />
                <Action
                  label="确认本机生成封面"
                  disabled={form.busy()}
                  run={() => void form.pickCover(description())}
                />
              </View>
            ) : null}

            <View class="gap-1">
              <Text class={heading} style={serif}>
                书名
              </Text>
              <View
                class="flex-row gap-2 items-center border-b"
                style={{ borderColor: focused() ? accent() : "#998e7868" }}
              >
                <Input
                  testID="bookName"
                  class="flex-1 h-[38px] pr-5"
                  style={{
                    ...serif,
                    fontSize: d().title ? 18 : 14,
                    fontWeight: d().title ? "700" : "400",
                    color: theme().ink,
                    placeholderColor: theme().secondary + "9c",
                  }}
                  value={d().title}
                  placeholder="请输入作品名称"
                  onFocus={() => focused.set(true)}
                  onBlur={() => focused.set(false)}
                  onChange={(e) => form.update({ title: e.value })}
                />
                <View
                  class="absolute bottom-2 right-0"
                  style={{ pointerEvents: "none" }}
                >
                  <BookIcon
                    icon="nib"
                    size={12}
                    color={focused() ? accent() : theme().secondary}
                  />
                </View>
              </View>
            </View>
            <View class="gap-1">
              <Text class={heading} style={serif}>
                首发平台
              </Text>
              <View class="flex-row flex-wrap gap-3">
                {platforms.map(([platform, label]) =>
                  choice(
                    label,
                    d().platform === platform ||
                      (label === "其他" && customPlatform()),
                    () => form.update({ platform }),
                    platformDot[label],
                  ),
                )}
              </View>
              {customPlatform() ? (
                <Text class={body}>首发平台 · {d().platform}</Text>
              ) : null}
            </View>
            <View class="gap-1">
              <Text class={heading} style={serif}>
                作品视角
              </Text>
              <View class="flex-row flex-wrap gap-3">
                {viewpoints.map((perspective) =>
                  choice(perspective, d().perspective === perspective, () =>
                    form.update({ perspective }),
                  ),
                )}
                {viewpoints.includes(d().perspective) ? null : (
                  <Text class={body}>{d().perspective}</Text>
                )}
              </View>
            </View>
            <View class="gap-1">
              <Text class={heading} style={serif}>
                目标读者
              </Text>
              <View class="flex-row flex-wrap gap-3">
                {(Object.keys(audiences) as (keyof typeof audiences)[]).map(
                  (audience) =>
                    choice(
                      audiences[audience],
                      d().audience === audience,
                      () => form.update({ audience }),
                      dot[audience],
                    ),
                )}
              </View>
            </View>
            {d().audienceText ? (
              <Text class={body}>读者说明 · {d().audienceText}</Text>
            ) : null}
            {d().voice ? (
              <Text class={body}>叙述口吻 · {d().voice}</Text>
            ) : null}
            {pick("分类", d().category, categories)}
            {pick("作品分组", d().group, ["", ...app.catalog.groups()])}
            <View class="gap-1">
              <Text class={heading} style={serif}>
                标签
              </Text>
              <View class="flex-row flex-wrap items-center gap-[7px] border-b border-[#998e7868] py-[4.75px]">
                {d().tags.map((tag, i) => (
                  <Button
                    class={
                      "h-5 justify-center px-2 rounded border border-[#998e7830] bg-[#998e780c] hover:bg-[#998e7838]" +
                      feedback
                    }
                    onPress={() => remove(i)}
                  >
                    <Text
                      style={{
                        ...serif,
                        fontSize: 10,
                        color: theme().secondary,
                      }}
                    >
                      {tag + " ×"}
                    </Text>
                  </Button>
                ))}
                <Input
                  class="flex-1 min-w-24 h-[30.5px] text-xs"
                  style={{
                    ...serif,
                    color: theme().ink,
                    placeholderColor: theme().secondary + "9c",
                  }}
                  testID="bookTag"
                  placeholder="+ 添加标签 (回车)"
                  value={form.tag()}
                  submitBehavior="submit"
                  onChange={(e) => {
                    form.tag.set(e.value);
                    form.request.set(null);
                  }}
                  onKeyPress={(e) => {
                    if (e.key === "Backspace" && !form.tag() && d().tags.length)
                      remove(d().tags.length - 1);
                  }}
                  onSubmit={form.addTag}
                />
                {form.tag().trim() ? (
                  <Action label="添加标签" compact run={form.addTag} />
                ) : null}
              </View>
            </View>
            <View class="gap-1.5 mt-2">
              <View class="flex-row gap-2 items-center flex-wrap">
                <Text class={"flex-1 " + heading} style={serif}>
                  作品简介
                </Text>
                <Button
                  class={
                    "w-[72px] h-5 flex-row gap-1 items-center justify-center rounded hover:bg-[#998e7822]" +
                    feedback
                  }
                  disabled={form.busy()}
                  onPress={() =>
                    form.prepare(app.models.scenes.intro.resolve(), false)
                  }
                >
                  <BookIcon icon="refresh" size={10} />
                  <Text
                    style={{ ...serif, color: theme().secondary, fontSize: 10 }}
                  >
                    {form.operation() === "生成" ? "生成中…" : "生成"}
                  </Text>
                </Button>
                <Button
                  class={
                    "flex-row gap-1 items-center justify-center rounded-full border border-[#fcd34d] bg-[#fffbeb] w-[100px] h-5 hover:opacity-80" +
                    feedback
                  }
                  style={{
                    backgroundImage:
                      "linear-gradient(135deg, #ffffff, #fffbeb)",
                  }}
                  disabled={form.busy()}
                  onPress={() =>
                    form.prepare(app.models.scenes.intro.resolve(), true)
                  }
                >
                  <BookIcon icon="wand" size={10} color="#a16e25" />
                  <Text class="text-[10px] font-bold text-[#78350f]">
                    {form.operation() === "润色" ? "润色中…" : "AI 润色"}
                  </Text>
                </Button>
                {form.undo() !== null && !form.busy() ? (
                  <Action
                    label="撤销"
                    compact
                    run={() => {
                      form.update({ intro: form.undo()! });
                      form.undo.set(null);
                      form.message.set("已撤销本次润色");
                    }}
                  />
                ) : null}
              </View>

              <View
                testID="bookIntroFrame"
                class={
                  "rounded-md hover:border-[#ae7d72] focus-within:border-[#963924] " +
                  field
                }
              >
                <Input
                  class="h-32 p-3 text-sm"
                  style={{
                    ...serif,
                    lineHeight: 22,
                    color: theme().ink,
                    placeholderColor: theme().secondary,
                  }}
                  testID="bookIntro"
                  multiline
                  maxLength={Math.max(500, Array.from(d().intro).length)}
                  value={d().intro}
                  placeholder="请输入作品简介，精彩的简介能吸引更多读者..."
                  onChange={(e) => form.update({ intro: e.value })}
                />
                <Text
                  class="text-[10px] self-end pb-2 pr-3"
                  style={{ color: theme().secondary }}
                >
                  {d().intro.length}/500
                </Text>
              </View>
            </View>
            {form.request() ? (
              <View class="gap-2">
                <Text class={heading}>
                  {isRemote(form.request()?.model) ? "云端模型" : "本机模型"} ·{" "}
                  {form.request()?.model} · 温度 {form.request()?.temperature}
                </Text>
                <Text class={body}>{form.request()?.input}</Text>
                <Action
                  label={
                    isRemote(form.request()?.model)
                      ? "核对云端请求"
                      : "确认发送到本机模型"
                  }
                  run={() => void form.generate()}
                />
                <Action label="取消生成" run={() => form.request.set(null)} />
              </View>
            ) : null}
          </View>
        </View>
      </Scroll>
      <View
        class={
          "flex-row gap-3 py-3 px-3.5 items-center border-t bg-[#e8e5de99] dark:bg-[#29272288] " +
          panelLine
        }
      >
        <View class="flex-1 items-start">
          {form.busy() ? (
            <Action label={"停止" + form.operation()} compact run={form.stop} />
          ) : null}
        </View>
        <Button
          class={
            "w-[70px] h-[38px] rounded-md border items-center justify-center " +
            option +
            feedback
          }
          testID="cancelBook"
          onPress={form.cancel}
        >
          <Text class="text-sm" style={{ ...serif, color: theme().secondary }}>
            取消
          </Text>
        </Button>
        <Button
          class={
            "flex-row items-center gap-1.5 justify-center w-[90px] h-[38px] rounded-md hover:opacity-80" +
            feedback
          }
          style={{
            backgroundColor: theme().accent,
            backgroundImage: inkSheen,
            boxShadow: "0px 3px 9px #241f1b1a",
          }}
          disabled={form.busy()}
          testID="submitBook"
          onPress={submit}
        >
          <BookIcon icon="nib" size={14} color="#ffffff" />
          <Text class="text-sm text-white font-bold" style={serif}>
            落笔
          </Text>
        </Button>
      </View>
      <ToastHost app={p.app} modal />
    </Dialog>
  );
}
