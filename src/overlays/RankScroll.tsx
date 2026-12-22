import { View, Text, WebView, type WebViewRef, signal, cleanup } from "nsh";
import { fanqieUrl, scrollFanqie } from "../core/fanqieScroll";
import type { RankingRow } from "../core/charts";

// Only the visible ranking list is returned. The script has no bridge to
// books, storage, local files or credentials. Never follow detail links.
const sampleList = `(() => {
  const list=document.querySelector(".muye-rank-book-list");
  const html=list?.outerHTML||"";
  if(html.length>4194304)throw Error();
  list?.querySelector(".rank-book-item:last-child")?.scrollIntoView({block:"end"});
  window.scrollTo(0,document.documentElement.scrollHeight);
  return {location:location.origin+location.pathname,html};
})()`;
export type ScrollJob = {
  code: string;
  done: (rows: RankingRow[]) => void;
  fail: () => void;
};
export function RankScroll(p: { job: ScrollJob }) {
  const job = p.job;
  const url = fanqieUrl(job.code);
  let web: WebViewRef | undefined,
    active = true,
    started = false;
  const progress = signal("正在打开番茄公开榜单");
  const timeout = setTimeout(job.fail, 30000);
  cleanup(() => {
    active = false;
    clearTimeout(timeout);
    web?.stopLoading();
    job.fail();
  });
  async function loaded(page: string) {
    if (page !== url) return job.fail();
    if (!active || started) return;
    started = true;
    try {
      const rows = await scrollFanqie(
        job.code,
        async (round) => {
          if (round) await new Promise((resolve) => setTimeout(resolve, 900));
          if (!active || !web) throw Error();
          progress.set("滚动读取 · " + round + " / 12");
          return (await web.evaluate(sampleList, { timeout: 2500 })).value;
        },
        () => active,
      );
      if (active) job.done(rows);
    } catch {
      if (active) job.fail();
    }
  }
  return (
    <View class="rounded-lg border border-[#998e7844] overflow-hidden">
      <Text class="text-sm p-2 text-[#6d6054] dark:text-[#d1c7b8]">
        {progress()}
      </Text>
      <WebView
        class="h-56"
        ref={(v) => {
          web = v;
        }}
        incognito
        src={url}
        allowNavigation={["fanqienovel.com"]}
        onLoadStart={(e) => {
          if (e.url !== url) job.fail();
        }}
        onLoad={(e) => void loaded(e.url)}
        onError={job.fail}
      />
    </View>
  );
}
