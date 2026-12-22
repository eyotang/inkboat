import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "rankcompare",
  folder: "rank-compare-preview",
  support: ["rankAnalysisSeed.ts"],
  host: "RankAnalysis",
  scenario: "RankCompare",
  names: ["duplicate", "category", "fortnight", "removed", "dark"],
});
