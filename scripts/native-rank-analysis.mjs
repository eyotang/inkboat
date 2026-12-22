import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "rankanalysis",
  folder: "rank-analysis-preview",
  support: ["rankAnalysisSeed.ts"],
  host: "RankAnalysis",
  names: "analysis compare dark hover month narrow empty table".split(" "),
});
