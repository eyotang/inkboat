import process from "process";
export function speak(text: string, voice: string, rate: number) {
  if (
    !/^[A-Za-z]*$/.test(voice) ||
    !Number.isSafeInteger(rate) ||
    text.length > 120
  )
    throw Error("朗读设置无效");
  const child = process.spawn(
    "/usr/bin/say",
    ["-v", voice, "-r", String(rate), "-f", "-"],
    { stdin: "pipe", timeoutMs: 180000 },
  );
  const done = new Promise<boolean>((resolve) => {
    child.on("exit", (e) => {
      resolve(e.code === 0);
      child.dispose();
    });
  });
  try {
    child.write(text + "\n");
    child.end();
  } catch {
    child.kill();
    throw Error("无法朗读");
  }
  return { done, stop: () => child.kill() };
}
