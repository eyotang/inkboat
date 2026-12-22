import { QRInputError, qrMatrix } from "../exchange/qr.ts";

export const loginCodeSize = 212;

export function loginGrid(content: string) {
  try {
    const matrix = qrMatrix(content);
    // Keep four white modules around the symbol and each edge on an integer
    // point. Adjacent dark cells share one rectangle per horizontal run.
    const step = Math.floor(loginCodeSize / (matrix.length + 8));
    if (step < 2) throw new QRInputError("扫码内容过长，请刷新二维码");
    const margin = Math.floor((loginCodeSize - step * matrix.length) / 2);
    const runs: { x: number; y: number; width: number }[] = [];
    matrix.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!row[x]) continue;
        const first = x;
        while (row[x + 1]) x++;
        runs.push({
          x: margin + first * step,
          y: margin + y * step,
          width: (x - first + 1) * step,
        });
      }
    });
    return { step, runs, error: "" };
  } catch (error) {
    return {
      step: 0,
      runs: [],
      error:
        error instanceof QRInputError
          ? error.message
          : "二维码生成失败，请刷新后重试",
    };
  }
}
