import { interfaceFont } from "../ui/typography";
import { Clipboard, openUrl, signal, View, Text, windowSize } from "nsh";
import { Input, Button } from "nsh/base";
import { dark, surface, ink as buttonInk } from "../ui/Action";
import { AgentLogo } from "../ui/AgentLogo";
import { projectUrl } from "../core/release";
import type { ApplicationState } from "../state/application";
import { themes } from "../core/skin";
import { feedbackPreview } from "../core/feedback";
import { RescueCopy } from "./RescueCopy";

const issues = projectUrl + "/issues/new";
const card = "rounded-[14px] border border-[#998e783b] ";
const ink = "text-sm text-[#524a42] dark:text-[#e7ded0]";
const heading = "text-lg font-bold text-[#322920] dark:text-[#efe8db]";
const field = "text-[13px] font-semibold text-[#322920] dark:text-[#efe8db]";
const serif = { fontFamily: interfaceFont };
const input = "border border-[#a1957e77] px-4 focus:border-[#8b5748] " + ink;
export function Feedback(p: { app: ApplicationState }) {
  const colors = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const panel = () => ({ backgroundColor: colors().surface });
  const accent = () => (dark() ? "#ffb39b" : colors().accent);
  const context = p.app.palette.feedbackContext;
  const title = signal(""),
    description = signal(""),
    status = signal("");
  const contactStatus = signal("");
  const mobile = () => windowSize().width <= 768;
  const available = signal(windowSize().width - 280);
  const wide = () => available() > 800;
  const contextWidth = signal(0);
  const cellWidth = () => {
    const width = contextWidth();
    const count = Math.max(1, Math.floor((width + 12) / 232));
    return Math.floor((width + 12) / count) - 12;
  };
  function action(label: string, run: () => void, primary = false) {
    const tone = primary ? ("primary" as const) : ("normal" as const);
    return (
      <Button
        class={surface({ tone }) + " items-center justify-center h-[38px] px-5"}
        onPress={run}
      >
        <Text class={buttonInk({ tone })} style={serif}>
          {label}
        </Text>
      </Button>
    );
  }
  const preview = () => feedbackPreview(title(), description(), context());
  function example() {
    if (!title().trim()) title.set("页面功能异常反馈");
    if (!description().trim())
      description.set("问题页面：\n复现步骤：\n实际结果：\n期望结果：");
    status.set("");
  }
  async function go(target: string) {
    const report = target === issues ? status : contactStatus;
    if (target !== issues) report.set("");
    try {
      if ((await openUrl(target)).opened) return;
    } catch {}
    report.set("未能打开页面，请在浏览器中访问 " + target);
  }
  async function copy(kind: "draft" | "issue") {
    if (kind === "issue" && (!title().trim() || !description().trim())) {
      status.set(!title().trim() ? "请输入问题标题" : "请输入问题描述");
      return;
    }
    const report = status;
    try {
      const result = await Clipboard.writeText(preview());
      if (result === "failed") throw Error();
      report.set(
        kind === "issue"
          ? "内容已复制，请在 GitHub 页面粘贴"
          : "反馈内容已复制",
      );
    } catch {
      report.set(
        kind === "issue"
          ? "自动复制失败，请回来点「复制内容」后再粘贴"
          : "复制失败，请手动复制页面内容",
      );
    }
    if (kind === "issue") await go(issues);
  }
  return (
    <View
      class="pt-6 pb-10 items-center"
      onLayout={(e) => available.set(e.bounds.size.width)}
    >
      <View
        testID="feedbackCard"
        class={card + "w-full shadow-sm"}
        style={{
          maxWidth: 1180,
          paddingHorizontal: mobile() ? 18 : 32,
          paddingVertical: mobile() ? 24 : 32,
          backgroundColor: colors().surface + "d9",
        }}
      >
        <Text
          class="mb-2 text-xs"
          style={{ letterSpacing: 1.44, color: accent() }}
        >
          反馈中心
        </Text>
        <Text
          class="mb-3 font-bold"
          style={{
            fontFamily: interfaceFont,
            fontSize: mobile() ? 28 : 32,
            color: colors().ink,
          }}
        >
          问题反馈
        </Text>
        <Text
          class="mb-6"
          style={{
            ...serif,
            fontSize: 16,
            color: colors().secondary,
            lineHeight: 28,
          }}
        >
          确认预览后，可将反馈复制到砚舟的 GitHub Issues 页面。
        </Text>
        <View class={wide() ? "flex-row gap-6 items-start" : "gap-6"}>
          <View
            testID="feedbackForm"
            class={
              card + (wide() ? "flex-1 " : "") + (mobile() ? "p-4" : "p-5")
            }
            style={panel()}
          >
            {context().length ? (
              <View
                class={card + "p-5 mb-6 gap-[14px]"}
                testID="feedbackContext"
              >
                <Text class={heading} style={{ ...serif, lineHeight: 25 }}>
                  当前上下文
                </Text>
                <View
                  class="flex-row flex-wrap gap-3"
                  onLayout={(e) => contextWidth.set(e.bounds.size.width)}
                >
                  {context().map(([label, value]) => (
                    <View
                      class={card + "py-3 px-[14px] gap-1.5"}
                      style={{
                        width: contextWidth() ? cellWidth() : undefined,
                        maxWidth: "100%",
                        backgroundColor: colors().paper + "80",
                      }}
                    >
                      <Text
                        class="text-xs"
                        style={{
                          ...serif,
                          color: colors().secondary,
                          lineHeight: 17,
                        }}
                      >
                        {label}
                      </Text>
                      <Text class={ink} style={{ ...serif, lineHeight: 22.4 }}>
                        {value}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <View class="gap-2 mb-5">
              <Text class={field} style={{ ...serif, lineHeight: 18.5 }}>
                问题标题
              </Text>
              <Input
                class={input + " h-9 rounded-md"}
                style={{
                  ...serif,
                  backgroundColor: dark() ? colors().paper : "#fffefa",
                  placeholderColor: colors().secondary,
                }}
                accessibilityLabel="问题标题"
                testID="feedbackTitle"
                maxLength={120}
                placeholder="例如：榜单页未找到作品入口失效"
                value={title()}
                onChange={(e) => {
                  title.set(e.value);
                  status.set("");
                }}
              />
            </View>
            <View class="gap-2 mb-6">
              <Text class={field} style={{ ...serif, lineHeight: 18.5 }}>
                问题描述
              </Text>
              <Input
                class={input + " h-[180px] rounded-xl py-[14px]"}
                style={{
                  ...serif,
                  placeholderColor: colors().secondary,
                  lineHeight: 23.8,
                }}
                accessibilityLabel="问题描述"
                testID="feedback"
                multiline
                maxLength={5000}
                placeholder="请尽量写清页面入口、操作步骤、实际结果和期望结果。"
                value={description()}
                onChange={(e) => {
                  description.set(e.value);
                  status.set("");
                }}
              />
            </View>
            <View class={card + "p-5 mb-6 gap-[14px]"}>
              <Text class={heading} style={{ ...serif, lineHeight: 25 }}>
                反馈预览
              </Text>
              <Text
                testID="feedbackPreview"
                style={{
                  userSelect: "text",
                  fontFamily: "Menlo",
                  fontSize: 13,
                  lineHeight: 23.4,
                  color: colors().secondary,
                }}
              >
                {preview()}
              </Text>
            </View>
            <View
              class={
                mobile() ? "gap-3" : "flex-row justify-end flex-wrap gap-3"
              }
            >
              {action("填入示例", example)}
              {action("复制内容", () => copy("draft"))}
              {action("复制并前往 GitHub", () => copy("issue"), true)}
            </View>
            {status() ? <Text class={ink + " mt-3"}>{status()}</Text> : null}
            {p.app.layout === "portable" ? (
              <View class="mt-3">
                <RescueCopy label="展开反馈草稿" raw={preview} />
              </View>
            ) : null}
          </View>
          <View
            class={card + "gap-[18px]"}
            testID="feedbackContact"
            style={{
              ...panel(),
              position: wide() ? "sticky" : "relative",
              top: wide() ? 20 : undefined,
              width: wide() ? 360 : undefined,
              padding: mobile() ? 16 : 24,
            }}
          >
            <AgentLogo size={64} />
            <Text class={heading} style={serif}>
              砚舟
            </Text>
            <Text class={ink}>
              提交前请删除书稿、密钥和个人信息。打开项目页面时不会自动发送反馈内容。
            </Text>
            {action("砚舟项目主页", () => go(projectUrl))}
            {action("查看已有问题", () => go(projectUrl + "/issues"))}
            {contactStatus() ? (
              <Text class={ink}>{contactStatus()}</Text>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}
