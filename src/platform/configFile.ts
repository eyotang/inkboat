import { mkdir, readFile, rmdir, lstat } from "fs/promises";
import { atomic } from "./streamFile";
import { configDatabase } from "./configDatabase";

export function desktopConfig(root: string) {
  const dir = root + "/config";
  const path = dir + "/settings.sqlite";
  const lock = dir + "/write.lock";
  return configDatabase({
    async read() {
      try {
        return await readFile(path);
      } catch (error) {
        if ((error as { code?: string }).code !== "ENOENT") throw error;
      }
    },
    write: (bytes) => atomic(path, bytes),
    async lock() {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      for (let attempt = 0; attempt < 200; attempt++) {
        try {
          await mkdir(lock);
          return () => rmdir(lock);
        } catch (error) {
          if ((error as { code?: string }).code !== "EEXIST") throw error;
          // Recover an abandoned lock after an interrupted write.
          const stat = await lstat(lock).catch(() => null);
          if (stat && Date.now() - stat.mtimeMs > 60000)
            await rmdir(lock).catch(() => {});
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      }
      throw Error("配置数据库正在被其他窗口写入");
    },
  });
}
