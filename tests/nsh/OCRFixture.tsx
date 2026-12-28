import { start } from "../../src/entry/start";
import { desktop } from "../../src/platform/desktop";
import { scanResult } from "../../src/core/studyScan";

// Deterministic local OCR output at the platform boundary. The app still
// runs the real file checks, review, chapter parser, repository and UI.
desktop.scanStudy = async () =>
  scanResult([(await desktop.storage.getItem("ocr-output")) ?? "I"], 1);
start();
