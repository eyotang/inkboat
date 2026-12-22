// Embedded in the native module. The SDK owns its session, stream decoder,
// tool loop and message ordering. Only the NSH host can contact a model.
import { createInterface } from "node:readline";
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
const emit = (message) => process.stdout.write(JSON.stringify(message) + "\n");
const fail = () => {
  emit({ type: "failed" });
  process.exitCode = 1;
  input.close();
};
let drained,
  finish,
  response,
  tool,
  started = false;
const origin = "https://inkboat.invalid/v1";
const encoder = new TextEncoder();
globalThis.fetch = async (url, init) => {
  if (
    String(url) !== origin + "/chat/completions" ||
    init?.method !== "POST" ||
    response ||
    tool
  )
    throw Error();
  const { messages, stream } = JSON.parse(init.body);
  if (!stream || messages[0].role !== "system") throw Error();
  // The SDK's default system message includes the absolute working directory.
  // The parent supplies the actual writing prompt, model and schema itself.
  drained = new Promise((resolve) => {
    finish = resolve;
  });
  emit({ type: "request", messages: messages.slice(1) });
  return new Response(
    new ReadableStream({
      start(controller) {
        response = { controller, consumed: false };
      },
      cancel() {
        // The OpenAI decoder cancels its stream as soon as it sees [DONE].
        if (response) response.consumed = true;
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
};

async function run({ text, tools, system, resume }) {
  const {
    ModelRuntime,
    SessionManager,
    parseSessionEntries,
    SettingsManager,
    DefaultResourceLoader,
    createAgentSession,
  } = await import("./pi/dist/bundle/index.js");
  const modelRuntime = await ModelRuntime.create({
    credentials: { list: async () => [], read: async () => undefined },
    modelsPath: null,
    allowModelNetwork: false,
  });
  modelRuntime.registerProvider("inkboat", {
    api: "openai-completions",
    baseUrl: origin,
    apiKey: "local-pipe",
    models: [
      {
        id: "inkboat",
        name: "InkBoat",
        reasoning: false,
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 128000,
        maxTokens: 4096,
      },
    ],
  });
  const model = modelRuntime.getModel("inkboat", "inkboat");
  const settingsManager = SettingsManager.inMemory({
    retry: { enabled: false },
    compaction: { enabled: false },
  });
  const cwd = process.cwd();
  const sessionManager = SessionManager.inMemory(cwd);
  if (resume) {
    // The host checks the book and selected messages before sending this
    // projection. Do not allow filesystem paths or extensions in a resume.
    const entries = parseSessionEntries(resume.jsonl);
    if (
      entries.length < 2 ||
      entries.length > 20 ||
      entries[0].type !== "session" ||
      entries[0].version !== 3 ||
      entries[0].cwd !== "." ||
      entries[0].parentSession ||
      entries.at(-1).id !== resume.leaf
    )
      throw Error();
    const seen = new Set();
    let parent = null;
    for (const e of entries.slice(1)) {
      if (
        !/^[a-f0-9]{8,25}$/.test(e.id) ||
        seen.has(e.id) ||
        e.parentId !== parent
      )
        throw Error();
      if (e.type === "custom") {
        if (
          !["yichuang-book", "inkboat-tools", "inkboat-paused"].includes(
            e.customType,
          )
        )
          throw Error();
      } else if (
        e.type !== "message" ||
        !["user", "assistant"].includes(e.message.role) ||
        e.message.content.length !== 1 ||
        e.message.content[0].type !== "text" ||
        typeof e.message.content[0].text !== "string"
      )
        throw Error();
      seen.add(e.id);
      parent = e.id;
    }
    // Pi 1.3.0's file loader uses this same deserializer for v3 entries.
    // Keep the manager non-persisting; only the host can commit the file.
    sessionManager._loadEntries(entries);
    sessionManager.branch(resume.leaf);
  }
  // Leave the loader undiscovered. No project files, extensions or global settings.
  const resourceLoader = new DefaultResourceLoader({
    cwd,
    agentDir: cwd,
    settingsManager,
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    builtinExtensions: [],
  });
  resourceLoader.getSystemPrompt = () => system;
  const names = tools.map((t) => t.name);
  let inputTokens = 0,
    outputTokens = 0;
  const usage = () => {
    const result = { inputTokens, outputTokens };
    inputTokens = 0;
    outputTokens = 0;
    return result;
  };
  const customTools = tools.map((schema) => ({
    ...schema,
    label: schema.name,
    execute: async (id, args) => {
      // The SDK can decode [DONE] before the final pipe frame arrives.
      await drained;
      if (tool || response) throw Error();
      return new Promise((resolve) => {
        tool = { id, resolve };
        emit({ type: "tool", id, name: schema.name, args, ...usage() });
      });
    },
  }));
  const { session } = await createAgentSession({
    modelRuntime,
    model,
    settingsManager,
    sessionManager,
    resourceLoader,
    cwd,
    agentDir: cwd,
    thinkingLevel: "off",
    tools: names,
    customTools,
  });
  const active = session.getActiveToolNames();
  if (
    active.length !== names.length ||
    active.some((name) => !names.includes(name))
  )
    throw Error();
  let bad = false;
  session.subscribe((e) => {
    if (
      e.type === "message_update" &&
      e.assistantMessageEvent.type === "text_delta"
    )
      emit({ type: "delta", text: e.assistantMessageEvent.delta });
    if (e.type === "message_end" && e.message.role === "assistant") {
      const msg = e.message;
      inputTokens += msg.usage.input;
      outputTokens += msg.usage.output;
      if (
        msg.stopReason === "toolUse" &&
        msg.content.filter((x) => x.type === "toolCall").length !== 1
      )
        bad = true;
      if (!["toolUse", "stop"].includes(msg.stopReason) || bad) fail();
    }
    if (e.type === "tool_execution_end" && e.isError) fail();
  });
  try {
    await session.prompt(text, { expandPromptTemplates: false });
    await drained;
    const last = session.messages.at(-1);
    if (
      bad ||
      last?.role !== "assistant" ||
      last.stopReason !== "stop" ||
      last.content.some((x) => x.type === "toolCall")
    )
      throw Error();
    const answer = last.content
      .filter((x) => x.type === "text")
      .map((x) => x.text)
      .join("");
    if (!answer.trim()) throw Error();
    emit({ type: "answer", answer, ...usage() });
  } finally {
    session.dispose();
    input.close();
  }
}
input.on("line", (line) => {
  try {
    const data = JSON.parse(line);
    if (!started && data.type === "begin") {
      started = true;
      run(data).catch(fail);
    } else if (response && data.type === "chunk") {
      if (!response.consumed)
        response.controller.enqueue(encoder.encode(data.text));
    } else if (response && data.type === "end") {
      if (!response.consumed) response.controller.close();
      response = undefined;
      finish();
    } else if (tool && data.type === "result" && tool.id === data.id) {
      const pending = tool;
      tool = undefined;
      pending.resolve({
        content: [{ type: "text", text: data.result }],
        details: null,
      });
    } else throw Error();
  } catch {
    fail();
  }
});
input.on("close", () => process.stdin.unref());
