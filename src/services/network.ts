import { searchBooks } from "./bookSearch";
import { listTextModels } from "./textModels";
import type { Authorization } from "../core/providers";
import { localModels } from "./models";
import { fanqie } from "./fanqie";
import { qidian } from "./qidian";
import { synthesize } from "./speech";
import { generateImage, listImageModels } from "./image";
import { generateCover } from "./cover";
import { qimao, upstreamRelease } from "./online";
import { streamLocal } from "./stream";
import { runLocal } from "./workflow";
import { toolChat } from "./toolChat";
import { createWeixinClient } from "./weixin";

export function networkServices() {
  return {
    searchBooks,
    fanqie,
    qidian,
    synthesize,
    models: localModels,
    cover: generateCover,
    image: generateImage,
    imageList: (code: string, signal: AbortSignal, authorize?: Authorization) =>
      listImageModels(code, signal, authorize),
    textList: listTextModels,
    qimao,
    release: upstreamRelease,
    runLocal,
    toolChat,
    streamLocal,
    weixin: createWeixinClient(),
  };
}
