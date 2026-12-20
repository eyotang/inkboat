// Same loopback allowlist as the default native endpoint. Never infer an external URL from a model name.
export const prefix = "[v1] ";
export const root = "http://127.0.0.1:11434";
export function localModel(model: string) {
  const compatible = model.trim().startsWith(prefix);
  const name = compatible
    ? model.trim().slice(prefix.length).trim()
    : model.trim();
  if (!name || name === "[v1]" || /cloud|[\r\n]/i.test(name))
    throw Error("模型名无效");
  return {compatible,name};
}
export function generation(model: string, prompt: string, stream: boolean, temperature?: number) {
  if (temperature !== undefined && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2))
    throw Error("模型采样温度无效");
  const {compatible,name}=localModel(model);
  return {
    compatible,
    url: root + (compatible ? "/v1/chat/completions" : "/api/generate"),
    body: JSON.stringify(
      compatible
        ? { model: name, messages: [{ role: "user", content: prompt }], stream, temperature }
        : { model: name, stream, prompt, options: temperature === undefined ? undefined : {temperature} },
    ),
  };
}
type Choice = {
  message?: { content: string };
  delta?: { content?: string };
  finish_reason?: string | null;
};
type Reply = {
  choices?: Choice[];
  usage?: { prompt_tokens: number; completion_tokens: number };
  error?: unknown;
};
function tokens(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
}
export function completion(reply: Reply) {
  const choice = reply.choices?.[0];
  if (reply.error || !choice || choice.finish_reason !== "stop")
    throw Error("生成未完成");
  return {
    response: choice.message?.content,
    prompt_eval_count: tokens(reply.usage?.prompt_tokens),
    eval_count: tokens(reply.usage?.completion_tokens),
  };
}
export function eventReader() {
  let stopped = false,
    done = false,
    input = 0,
    output = 0;
  return (line: string) => {
    if (line.startsWith(":")) return;
    if (done || !line.startsWith("data:")) throw Error("响应异常");
    const value = line.slice(5).trim();
    if (value === "[DONE]") {
      if (!stopped) throw Error("缺少完成标记");
      done = true;
      return {
        response: "",
        done: true,
        prompt_eval_count: input,
        eval_count: output,
      };
    }
    const reply: Reply = JSON.parse(value);
    if (reply.error || !Array.isArray(reply.choices)) throw Error();
    if (reply.usage) {
      input = tokens(reply.usage.prompt_tokens);
      output = tokens(reply.usage.completion_tokens);
    }
    const choice = reply.choices[0];
    if (!choice && reply.usage) return;
    if (
      !choice ||
      stopped ||
      (choice.finish_reason && choice.finish_reason !== "stop")
    )
      throw Error("生成未完成");
    stopped = choice.finish_reason === "stop";
    return { response: choice.delta?.content ?? "", done: false };
  };
}
