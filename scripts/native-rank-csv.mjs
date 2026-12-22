import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "rankcsv",
  folder: "rank-csv-preview",
  host: "RankAll",
  scenario: "RankCsv",
  names: "cancel failed export filtered category".split(" "),
});
