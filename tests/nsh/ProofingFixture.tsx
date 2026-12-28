import { start } from "../../src/entry/start";
import { desktop } from "../../src/platform/desktop";
import { extractLocal } from "../../src/core/studyScan";

// Deterministic offline subprocess boundary. Preserve page extraction,
// mixed-PDF selection, review UI, parsing and the real repository.
desktop.scanStudy = async (kind, bytes, force, signal, progress) =>
  extractLocal(
    kind,
    force,
    async (tool,args) => {
      const pages = ((await desktop.storage.getItem("pdf-layer")) ?? "\f").split("\f");
      if (tool === "pdfinfo") return "Pages: "+(pages.length-1);
      if (tool === "pdftotext") return pages[Number(args[1])-1]+"\f";
      if (tool === "tesseract")
        return (await desktop.storage.getItem("recognized")) ?? "";
      return "";
    },
    signal,
    progress,
    false,
    bytes,
  );
start();
