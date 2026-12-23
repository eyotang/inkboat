import { localCover } from "../core/catalog";
import { compose, inspect } from "./coverRender";
import { createAgentCoverQueue } from "./agentCoverQueue";
import type { Services } from "./ports";
import type { Session } from "./session";

export type { AgentCovers } from "./agentCoverQueue";
export function createAgentCovers(
  session: Session,
  generate: Services["cover"],
  threadId?: () => string,
) {
  return createAgentCoverQueue(
    session,
    generate,
    {
      inspect,
      crop: async (url) => {
        const art = await inspect(url);
        // The reference implementation centres the original image in a 225:400 frame. Keep
        // the source width, reducing it only for excessive decoded surfaces.
        let width = Math.min(art.width, 1536);
        for (;;) {
          const bytes = await compose(
            art,
            [width, Math.round((width * 400) / 225)],
            null,
          );
          if (bytes.length <= 2097152 || width <= 450) return localCover(bytes);
          width = Math.max(450, Math.floor(width * 0.8));
        }
      },
    },
    threadId,
  );
}
