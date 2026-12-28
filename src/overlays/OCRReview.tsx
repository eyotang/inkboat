import { Image, Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";

type Studio = ApplicationState["studio"];
type Row = NonNullable<ReturnType<Studio["ocrReview"]>>;
export function OCRReview(p: { row: Row; cancel: () => void; name: string }) {
  const r = p.row,
    show = signal(false),
    failed = signal(false);
  const ink = "text-sm text-[#332c26] dark:text-[#f2eee7]";
  const hint = "text-xs text-[#675e55] dark:text-[#cec6bc]";
  return (
    <View class="gap-3 p-4 rounded-xl border border-[#998e7840] bg-[#fbfaf6] dark:bg-[#282722]">
      <Text class={"font-bold " + ink}>校对识别文字</Text>
      <Text class={hint}>{p.name + " · 本机 OCR " + r.ocr + " 页"}</Text>
      <Text class={hint}>{r.page()}</Text>
      {r.short ? (
        <Text class="text-sm text-[#91411d] dark:text-[#ffbd8b]">
          识别文字很少，可能是装饰图或误字。请对照原件，无正文时取消导入。
        </Text>
      ) : null}
      <Text class={hint}>
        装饰图可能被识别成文字。请核对原件，手动改字或预览调整。确认后才创建项目，取消或离开会放弃校对。
      </Text>
      {r.image && !failed() ? (
        <Image
          src={r.image}
          style={{ height: 168, objectFit: "contain" }}
          onError={() => failed.set(true)}
        />
      ) : (
        <Text class={hint}>请打开原文件对照页面。</Text>
      )}
      <View class="flex-row flex-wrap items-center gap-2">
        <Text class={hint}>
          第 {r.index() + 1} / {r.count} 段
        </Text>
        {r.count > 1 ? (
          <Action
            compact
            label="上一段"
            disabled={r.index() === 0}
            run={() => r.move(-1)}
          />
        ) : null}
        {r.count > 1 ? (
          <Action
            compact
            label="下一段"
            disabled={r.index() === r.count - 1}
            run={() => r.move(1)}
          />
        ) : null}
        <Action
          compact
          label={show() ? "收起识别原文" : "对照识别原文"}
          run={() => show.set(!show())}
        />
        <Action
          compact
          label="还原本段"
          disabled={r.text() === r.raw()}
          run={() => r.change(r.raw())}
        />
      </View>
      {show() ? <Text class={hint}>{r.raw()}</Text> : null}
      <Input
        multiline
        testID="ocrDraft"
        placeholder="请对照原件校正文字"
        class={
          ink +
          " p-3 h-[200px] rounded-lg border border-[#998e7855] bg-[#fffefa] dark:bg-[#292622]"
        }
        value={r.text()}
        onChange={(e) => r.change(e.value)}
      />
      {r.preview() !== null ? (
        <View class="gap-2">
          <Text class={hint}>调整预览 · 尚未修改本段</Text>
          <Text class={ink}>{r.preview() || "（本段将为空）"}</Text>
          <View class="flex-row flex-wrap gap-2">
            <Text class={hint}>请先应用或放弃本段调整</Text>
            <Action compact label="放弃调整" run={r.abandon} />
            <Action compact tone="primary" label="应用到本段" run={r.apply} />
          </View>
        </View>
      ) : (
        <View class="gap-2">
          {r.candidate() ? (
            <Text class={hint}>
              {"疑似装饰或短行 · 第 " +
                r.candidate()!.line +
                " 行「" +
                r.candidate()!.value +
                "」。也可能是正文，请对照后决定。"}
            </Text>
          ) : null}
          <View class="flex-row flex-wrap gap-2">
            {r.candidate() ? (
              <Action compact label="预览移除此行" run={r.tryRemoval} />
            ) : null}
            {r.marks().length > 1 ? (
              <Action compact label="下一处短行" run={r.nextMark} />
            ) : null}
            {r.hasSpaces() ? (
              <Action compact label="预览合并汉字间空格" run={r.trySpacing} />
            ) : null}
            {r.undo() !== null ? (
              <Action
                compact
                label="撤销调整"
                run={() => r.change(r.undo()!)}
              />
            ) : null}
          </View>
        </View>
      )}
      {r.error() ? (
        <Text class="text-sm text-[#982f21] dark:text-[#ffa990]">
          {r.error()}
        </Text>
      ) : null}
      <View class="flex-row flex-wrap gap-2">
        <Action label="取消导入" run={p.cancel} />
        <Action label="确认导入正文"
          disabled={r.preview() !== null}
          tone={r.preview() === null ? "primary" : "normal"}
          run={() => { if (r.preview() === null) r.confirm(); }} />
      </View>
    </View>
  );
}
