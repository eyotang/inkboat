import {
  Clipboard,
  Text,
  View,
  Scroll,
  signal,
  computed,
  cleanup,
  keymap,
  windowSize,
} from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { TransferBook, TransferFormat } from "../core/bookTransfer";
import { bookLabel } from "../core/identity";
import { themes } from "../core/skin";
import { Action, dark, feedback } from "../ui/Action";
import { BookIcon } from "./BookArt";

type Transfer = ApplicationState["bookTransfer"];
type Props = { m: Transfer };
const ink = "text-sm text-[#3e342c] dark:text-[#f4ece2]";
const heading = "text-base font-bold text-[#332b24] dark:text-[#f4ece2]";
const secondary = "text-xs text-[#6d6156] dark:text-[#d3c7b9]";
const card = "gap-3 p-4 border border-[#998e7844] bg-[#998e780a] rounded-xl";
const field =
  "text-sm text-[#3e342c] dark:text-[#f8efe5] border-[#a3937f66] focus:border-[#a34b38] dark:focus:border-[#ffbfa2]";

function Selection(p: Props) {
  const m = p.m;
  const limit = signal(12),
    opened = signal(-1);
  const editing = () =>
    !!m.destination() ||
    (m.format() === "TXT" && (m.importing() || m.subset()));
  const selected = (index: number) => m.selected().has(index);
  const groups = computed(() => {
    let remaining = limit();
    const result = [];
    for (const group of m.directory()) {
      if (remaining < 1) break;
      if (!group.chapters.length) continue;
      result.push({ ...group, rows: group.chapters.slice(0, remaining) });
      remaining -= group.chapters.length;
    }
    return result;
  });
  const summary = () =>
    m.stats().volumes +
    " 卷 · " +
    m.stats().chapters +
    " 章 · " +
    m.stats().words +
    " 字";
  return (
    <View class="gap-2">
      <View class="flex-row gap-2 items-center flex-wrap">
        <Text class={heading + " flex-1"}>章节预览</Text>
        {m.importing() && limit() < (m.target()?.chapters.length ?? 0) ? (
          <Text class={secondary}>仅展示前 {limit()} 章</Text>
        ) : null}
        {editing() ? (
          <Action
            compact
            label="全选"
            disabled={m.busy()}
            run={() => m.all()}
          />
        ) : null}
        {editing() ? (
          <Action
            compact
            label="清空选择"
            disabled={m.busy()}
            run={() => m.all(false)}
          />
        ) : null}
      </View>
      <Text class={secondary}>
        {editing() ? "已选 " : "共 "}
        {summary()}
      </Text>
      {groups().map(({ title, chapters, rows }) => (
        <View class="gap-1">
          <Button
            testID={"transferVolume-" + chapters[0].index}
            class={
              "flex-row items-center gap-2 px-2 py-2 rounded-md bg-[#998e781b]" +
              (editing() ? feedback : "")
            }
            disabled={!editing()}
            selected={chapters.every((c) => selected(c.index))}
            onPress={() => m.toggle(chapters.map((c) => c.index))}
          >
            <BookIcon icon="folder" size={14} />
            <Text class={ink + " font-bold flex-1 line-clamp-1"}>{title}</Text>
            <Text class={secondary}>
              {editing()
                ? chapters.filter((c) => selected(c.index)).length + " / "
                : ""}
              {chapters.length} 章
            </Text>
          </Button>
          {rows.map((c) => (
            <View class="gap-1">
              <View class="flex-row items-center gap-1">
                <Button
                  class={
                    "flex-1 flex-row gap-2 px-2 py-1.5 items-center rounded hover:bg-[#998e781c]" +
                    feedback
                  }
                  testID={"transferChapter-" + c.index}
                  selected={selected(c.index)}
                  onPress={() =>
                    editing()
                      ? m.toggle([c.index])
                      : opened.set(opened() === c.index ? -1 : c.index)
                  }
                >
                  {editing() ? (
                    <View
                      class={
                        "w-4 h-4 items-center justify-center border rounded " +
                        (selected(c.index)
                          ? "border-[#8b3f32] bg-[#8b3f32]"
                          : "border-[#998e78]")
                      }
                    >
                      {selected(c.index) ? (
                        <Text class="text-white text-xs font-bold">✓</Text>
                      ) : null}
                    </View>
                  ) : null}
                  <Text class={ink + " flex-1 line-clamp-1"}>{c.title}</Text>
                  <Text class={secondary}>{c.words} 字</Text>
                </Button>
                <Button
                  class={"p-2 rounded-md hover:bg-[#998e781c]" + feedback}
                  accessibilityLabel={"预览章节 " + (c.index + 1)}
                  onPress={() =>
                    opened.set(opened() === c.index ? -1 : c.index)
                  }
                >
                  <Text class={secondary}>
                    {opened() === c.index ? "收起" : "预览"}
                  </Text>
                </Button>
              </View>
              {opened() === c.index ? (
                <Text class={ink + " p-3 rounded-md bg-[#998e780d]"}>
                  {Array.from(m.target()!.chapters[c.index].body.slice(0, 800))
                    .slice(0, 400)
                    .join("") || "本章暂无正文"}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ))}
      {limit() < (m.target()?.chapters.length ?? 0) ? (
        <Action
          compact
          label="显示更多章节"
          run={() => limit.set(limit() + 24)}
        />
      ) : null}
    </View>
  );
}

function ImportBook(p: Props) {
  const m = p.m,
    drag = signal(false);
  const wide = () => windowSize().width >= 580;
  return (
    <View class="gap-4">
      {!m.target() ? (
        <View class="gap-1">
          <Text class={heading}>选择文件</Text>
          <Text class={secondary}>
            {m.destination()
              ? "支持 .txt / .json（本机解析，不上传）"
              : "支持 .txt / .json 本地导入"}
          </Text>
        </View>
      ) : null}
      <View
        testID="bookDrop"
        class="rounded-xl border"
        style={{
          borderStyle: "dashed",
          borderColor: drag() ? "#a34b38" : "#998e7890",
          backgroundColor: drag() ? "#a34b3816" : "#998e780b",
        }}
        onFileDragEnter={() => drag.set(true)}
        onFileDragLeave={() => drag.set(false)}
        onFileDrop={(e) => {
          drag.set(false);
          void m.pick(e);
        }}
      >
        <Button
          class={
            (wide() ? "flex-row " : "") +
            "gap-3 p-4 items-center rounded-xl hover:bg-[#998e781a]" +
            feedback
          }
          disabled={m.busy()}
          onPress={() => void m.pick()}
        >
          <BookIcon
            icon="load"
            size={22}
            color={dark() ? "#ffbfa2" : "#843629"}
          />
          <View class={wide() ? "flex-1 gap-1" : "items-center gap-1"}>
            {m.target() ? null : (
              <Text class={ink + " font-bold"}>点击选择或拖拽文件到此处</Text>
            )}
            <Text class={secondary + (wide() ? "" : " text-center")}>
              {m.filename()
                ? "已选择 · " + m.filename()
                : "建议使用 UTF-8 编码的 TXT，卷章标题以第几卷、第几章开头"}
            </Text>
          </View>
          <View class="py-1.5 px-3 border border-[#998e785f] rounded-md">
            <Text class={ink}>选择文件</Text>
          </View>
        </Button>
      </View>
      <View class="flex-row gap-2 items-center flex-wrap">
        <Action
          label="解析预览"
          run={() => m.preview()}
          disabled={m.busy() || !m.filename()}
        />
        {m.target() ? (
          <Text class={secondary}>
            识别到 {m.target()!.chapters.length} 章，{m.directory().length} 卷
          </Text>
        ) : null}
        {m.target() && m.format() === "TXT" ? (
          <Action
            compact
            label={m.split() ? "不分章" : "自动分章"}
            run={() => m.preview(!m.split())}
          />
        ) : null}
        {m.hasHeader() ? (
          <Action
            compact
            label={m.extractHeader() ? "保留原文扉页" : "提取书名简介"}
            run={() => m.preview(m.split(), !m.extractHeader())}
          />
        ) : null}
      </View>
      {m.target() ? (
        <View class={card}>
          <View class="gap-1">
            <Text class={heading}>导入预览</Text>
            <Text class={secondary}>
              {m.destination()
                ? m.keepVolumes()
                  ? "同名分卷追加章节，其余新建分卷。" +
                    (m.reuseShell() ? "首个选中分卷将替换空白目录。" : "")
                  : "已选章将追加至《" +
                    m.destination()!.book.name +
                    "》的「" +
                    m.destination()!.volume +
                    "」末尾，同名章保留。只导入章节内容、格式、简介和历史。"
                : "将创建新的作品，可先修改书名和简介。"}
            </Text>
          </View>
          {m.destination() && m.format() === "TXT" ? (
            <View class="gap-2">
              <View class="flex-row items-center gap-2 flex-wrap">
                <Text class={heading + " flex-1"}>分卷概览</Text>
                <Action
                  compact
                  label={m.keepVolumes() ? "合到当前卷" : "按原卷导入"}
                  run={() => m.forceVolume.set(!m.forceVolume())}
                />
              </View>
              <Scroll
                style={{ height: Math.min(104, m.directory().length * 26) }}
              >
                {m.directory().map((v) => (
                  <View class="flex-row items-center gap-3 h-[26px]">
                    <Text class={ink + " flex-1 line-clamp-1"}>{v.title}</Text>
                    <Text class={secondary}>{v.chapters.length} 章</Text>
                  </View>
                ))}
              </Scroll>
            </View>
          ) : null}
          {m.destination() ? null : (
            <View class="gap-3">
              <View class="gap-1" style={{ maxWidth: 420 }}>
                <Text class={secondary}>书名</Text>
                <Input
                  testID="transferTitle"
                  class={field + " h-10 border-b px-1 font-bold"}
                  placeholder="请输入书名"
                  value={m.title()}
                  onChange={(e) => m.title.set(e.value)}
                />
              </View>
              <View class="flex-row items-center">
                <Text class={secondary + " flex-1"}>简介（可选）</Text>
                <Text class={secondary}>{m.intro().length}/500</Text>
              </View>
              <Input
                testID="transferIntro"
                multiline
                class={field + " h-24 p-2 border rounded-md"}
                placeholder="可留空，系统将尝试从文件中识别"
                value={m.intro()}
                maxLength={Math.max(500, m.intro().length)}
                onChange={(e) => m.intro.set(e.value)}
              />
            </View>
          )}
          {m.warning() ? <Text class={secondary}>{m.warning()}</Text> : null}
          <Selection m={m} />
        </View>
      ) : null}
    </View>
  );
}

function ExportBook(p: { m: Transfer; label: string }) {
  const m = p.m;
  const words = computed(() =>
    m
      .directory()
      .reduce(
        (total, volume) =>
          total +
          volume.chapters.reduce((sum, chapter) => sum + chapter.words, 0),
        0,
      ),
  );
  function choice(format: TransferFormat, desc: string) {
    const active = () => m.format() === format;
    return (
      <Button
        class={
          "flex-1 min-w-32 p-3 gap-1.5 border rounded-lg hover:opacity-80" +
          feedback
        }
        style={{
          borderColor: active() ? "#a04c3d" : "#998e7850",
          backgroundColor: active() ? "#a04c3d18" : "#998e780a",
        }}
        selected={active()}
        disabled={m.busy()}
        onPress={() => m.selectFormat(format)}
      >
        <Text class={heading}>{format}</Text>
        <Text class={secondary}>{desc}</Text>
      </Button>
    );
  }
  async function copy() {
    const raw = m.output();
    if (!raw) return;
    try {
      const done = await Clipboard.writeText(raw);
      if (raw === m.output())
        m.message.set(
          done === "written"
            ? "已复制导出内容"
            : done === "failed"
              ? "复制失败"
              : "已请求复制",
        );
    } catch {
      if (raw === m.output()) m.message.set("复制失败");
    }
  }
  return (
    <View class="gap-4">
      <View class={card}>
        <Text class={heading}>当前作品 · {p.label}</Text>
        <Text class={secondary}>
          {m.target()?.profile?.category || "未分类"} · {m.directory().length}{" "}
          卷 · {m.target()?.chapters.length} 章 · {words()} 字
        </Text>
        {!m.subset() && m.target()?.profile?.intro ? (
          <Text class={ink + " line-clamp-3"}>
            {m.target()?.profile?.intro}
          </Text>
        ) : null}
      </View>
      <Text class={heading}>选择导出格式</Text>
      <View class="flex-row flex-wrap gap-3">
        {choice("TXT", "纯文本，兼容性最好")}
        {choice("JSON", "本地备份，可再次导入恢复")}
      </View>
      {m.format() === "TXT" ? (
        <View class="gap-3">
          <View class="flex-row items-center gap-2">
            <Action
              compact
              label="整书导出"
              selected={!m.subset()}
              disabled={m.busy()}
              run={() => m.selectFormat("TXT")}
            />
            <Action
              compact
              label="选章导出"
              selected={m.subset()}
              disabled={m.busy()}
              run={() => m.selectFormat("TXT", true)}
            />
          </View>
          <Text class={secondary}>
            {m.subset()
              ? "按目录顺序合并所选章节，保留卷名和章名。"
              : "导出书名、简介、分卷标题和章节正文。"}
          </Text>
        </View>
      ) : (
        <Text class={secondary}>
          整书备份包含封面、分卷、正文、版本记录、卡片、设定、速记和随书的参考数据。请妥善保管。
        </Text>
      )}
      {m.savedPath() || m.output() ? (
        <View class={card}>
          <Text class={ink}>{m.savedPath() || m.filename()}</Text>
          {m.output() ? (
            <Action label="复制导出内容" run={() => void copy()} />
          ) : (
            <Action label="显示导出文件" run={() => void m.reveal()} />
          )}
        </View>
      ) : null}
      {m.subset() ? <Selection m={m} /> : null}
    </View>
  );
}

export function BookTransfer(p: {
  app: ApplicationState;
  write: (item: TransferBook) => void;
}) {
  const m = p.app.bookTransfer;
  const ready = () =>
    !m.busy() &&
    !!m.target() &&
    (!m.subset() || m.selected().size > 0) &&
    (!m.importing() || m.selected().size > 0 || !m.target()?.chapters.length);
  const close = () => {
    if (!m.busy() || (!m.imported() && m.importing())) m.close();
  };
  cleanup(
    keymap.bind({ escape: close }, { when: "always", overFocused: true }),
  );
  function write() {
    const item = m.imported() ?? m.target();
    if (!item || m.busy()) return;
    m.close();
    p.write(item);
  }
  const small = () => windowSize().width < 525;
  const height = () =>
    m.importing()
      ? m.imported()
        ? 350
        : m.target()
          ? 745
          : windowSize().width < 580
            ? 455
            : 365
      : m.subset() || m.savedPath() || m.output()
        ? 630
        : 525;
  return (
    <Dialog
      open
      closeOnEscape={false}
      animation="fade"
      backdropClass="bg-[#201b1755]"
      class="m-auto rounded-xl shadow-lg border border-[#998e7840]"
      style={{
        width: Math.min(
          m.destination() ? 720 : m.importing() ? 860 : 520,
          windowSize().width - 32,
        ),
        height: Math.min(height(), windowSize().height - 36),
        backgroundColor:
          themes[dark() ? "dark" : p.app.desk.prefs().paperTone].surface,
      }}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
    >
      <View class="flex-row items-center gap-3 px-5 py-3 border-b border-[#998e7840]">
        <BookIcon icon={m.importing() ? "load" : "export"} size={16} />
        <Text class={heading + " flex-1"}>
          {m.destination() ? "导入章节" : m.mode()}
        </Text>
        <Button
          class={
            "rounded-full items-center justify-center w-7 h-7 hover:bg-[#998e781b]" +
            feedback
          }
          accessibilityLabel="关闭窗口"
          onPress={close}
        >
          <BookIcon icon="close" size={14} />
        </Button>
      </View>
      <Scroll class="flex-1">
        <View class={small() ? "p-3" : "p-5"}>
          {m.imported() ? (
            <View class={card}>
              <Text class={heading}>
                {m.busy()
                  ? "正在保存"
                  : p.app.session.failed()
                    ? "等待保存"
                    : "导入完成"}
              </Text>
              <Text class={ink}>书名 · {m.imported()!.name}</Text>
              {m.added() ? (
                <View class="gap-2">
                  <Text class={secondary}>章节已追加到当前书籍</Text>
                  <Text class={ink}>
                    新增分卷 {m.added()!.addedVolumes} · 新增章节{" "}
                    {m.added()!.addedChapters}
                  </Text>
                  <Text class={ink}>
                    新增字数 {m.added()!.addedWords} · 全书字数{" "}
                    {m.added()!.totalWords}
                  </Text>
                </View>
              ) : (
                <View class="gap-2">
                  {!m.busy() && !p.app.session.failed() ? (
                    <Text class={secondary}>已创建作品并保存章节</Text>
                  ) : null}
                  <Text class={secondary}>
                    {m.stats().volumes} 卷 · {m.stats().chapters} 章 ·{" "}
                    {m.stats().words} 字
                  </Text>
                </View>
              )}
              {m.warning() ? (
                <Text class={secondary}>{m.warning()}</Text>
              ) : null}
            </View>
          ) : m.importing() ? (
            <ImportBook m={m} />
          ) : (
            <ExportBook
              m={m}
              label={bookLabel(p.app.session.data(), m.target()!)}
            />
          )}
        </View>
      </Scroll>
      <View class="gap-2 px-4 py-3 border-t border-[#998e7840]">
        {m.message() ? <Text class={ink}>{m.message()}</Text> : null}
        <View class="flex-row gap-2 items-center flex-wrap justify-end">
          {!m.importing() ? (
            <Action label="返回正文" run={write} disabled={m.busy()} />
          ) : null}
          <Action label={m.importing() ? "关闭" : "取消"} run={close} />
          {m.imported() ? (
            <Action
              label="打开写作"
              tone="primary"
              run={write}
              disabled={m.busy()}
            />
          ) : (
            <Action
              label={
                m.destination() && !m.keepVolumes()
                  ? "追加到卷末"
                  : m.importing()
                    ? "确认导入"
                    : "开始导出"
              }
              tone="primary"
              disabled={!ready()}
              run={() => void (m.importing() ? m.accept() : m.save())}
            />
          )}
        </View>
      </View>
    </Dialog>
  );
}
