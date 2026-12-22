import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "rankreport",
  folder: "rank-report-preview",
  support: ["rankAnalysisSeed.ts"],
  host: "RankReport",
  scenario: "RankReport",
  names: "pending report dark narrow failed closed".split(" "),
});
