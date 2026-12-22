import type { ApplicationState } from "../state/application";
import { FontImport } from "./FontImport";
import { signal, Text, View } from "nsh";
import { Action } from "../ui/Action";
import { typingSounds } from "../core/typingSound";
export function TypingSoundOptions(p: { app: ApplicationState }) {
  const prefs = p.app.desk.prefs;
  return (
    <View class="gap-2">
      <Text class="dark:text-[#faf7ef]">打字提示音</Text>
      <View class="flex-row flex-wrap gap-2">
        {typingSounds.map(({ tone, label }) => (
          <Action
            compact
            label={label}
            selected={prefs().tone === tone}
            run={() => p.app.appearance.selectTone(tone)}
          />
        ))}
      </View>
      {p.app.appearance.message() ? (
        <Text class="dark:text-[#faf7ef]">{p.app.appearance.message()}</Text>
      ) : null}
    </View>
  );
}

export function Appearance(p: { app: ApplicationState }) {
  const importing = signal(false);
  const paper = p.app.paper;
  const a = p.app.appearance;
  const prefs = p.app.desk.prefs;
  const themes = { system: "跟随系统", dark: "深色", light: "浅色" };
  return (
    <View class="gap-2">
      <Text class="dark:text-[#faf7ef]">外观 · {themes[prefs().theme]}</Text>
      <View class="flex-row flex-wrap gap-3">
        <Action
          label="跟随系统"
          selected={prefs().theme === "system"}
          run={() => a.theme("system")}
        />
        <Action
          label="深色"
          selected={prefs().theme === "dark"}
          run={() => a.theme("dark")}
        />
        <Action
          label="浅色"
          selected={prefs().theme === "light"}
          run={() => a.theme("light")}
        />
      </View>
      <Text class="dark:text-[#faf7ef]">
        本机正文字体 · {p.app.fonts.family() || "系统"}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action label="霞鹜文楷" run={p.app.fonts.wenkai} />
        <Action label="导入本机字体" run={() => importing.set(true)} />
        <Action label="恢复系统字体" run={p.app.fonts.reset} />
      </View>
      {importing() ? (
        <FontImport
          app={p.app}
          submit={p.app.fonts.applyImport}
          close={() => importing.set(false)}
        />
      ) : null}
      <Text class="dark:text-[#faf7ef]">{p.app.fonts.message()}</Text>
      <Text class="dark:text-[#faf7ef]">
        界面字号 ·{" "}
        {prefs().scale ? Math.round(prefs().scale * 100) + "%" : "系统"}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        {[0, 0.9, 1, 1.1].map((v) => (
          <Action
            label={v ? "界面 " + Math.round(v * 100) + "%" : "系统字号"}
            run={() => paper.scale(v)}
          />
        ))}
      </View>
      <View class="flex-row flex-wrap gap-2">
        <Action
          label={prefs().grid ? "关闭网格线" : "开启网格线"}
          run={() => paper.toggle("grid")}
        />
        <Action
          label={prefs().pulse ? "关闭光标提示" : "开启光标提示"}
          run={() => paper.toggle("pulse")}
        />
        <Action label="选择背景图片" run={paper.choose} />
        {prefs().paper ? <Action label="移除背景" run={paper.clear} /> : null}
        <Action label="记住本章位置" run={paper.bookmark} />
      </View>
      <Text class="dark:text-[#faf7ef]">{paper.message()}</Text>
      <TypingSoundOptions app={p.app} />
      <View class="flex-row gap-2">
        <Action label="含标点" selected={prefs().wordCountMode==="all"&&!prefs().spaces} run={()=>a.countMode("all")}/>
        <Action label="不含标点" selected={prefs().wordCountMode==="text"} run={()=>a.countMode("text")}/>
      </View>
      <Action
        label={prefs().spaces && prefs().wordCountMode==="all" ? "编辑字数 · 包含空白" : "编辑字数 · 忽略空白"}
        run={a.countSpaces}
      />
      <Action
        label="全屏专注"
        run={() => {
          p.app.desk.concentrate();
          p.app.screen.enterFocus();
        }}
      />
    </View>
  );
}
