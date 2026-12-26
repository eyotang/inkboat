import { desktop } from "../../src/platform/desktop";
import { start } from "../../src/entry/start";

const replies = new Map<number, string>();
let ticket = 0;
desktop.cli = {
  async open(provider, model, prompt) {
    const id = ++ticket;
    if (!provider && !model && !prompt) {
      if (id === 1) throw Error("Cold launch");
      replies.set(
        id,
        JSON.stringify([
          {
            provider: "codexcli",
            status: "ready",
            models: ["gpt-fixture", "gpt-fixture", "--evil"],
          },
          { provider: "cursorcli", status: "ready", models: ["gpt-fixture"] },
          { provider: "claudecli", status: "missing" },
        ]),
      );
    } else if (
      provider === "codexcli" &&
      model === "gpt-fixture" &&
      prompt.includes("先帮我确认开场")
    ) {
      replies.set(
        id,
        JSON.stringify({ provider, status: "ok", text: "海边开场。" }),
      );
    } else throw Error("Unexpected CLI request");
    return id;
  },
  async read(id) {
    return replies.get(id)!;
  },
  stop(id) {
    replies.delete(id);
  },
};
start(undefined, "desktop");
