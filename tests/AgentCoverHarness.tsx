// The NSH headless engine has a 2D context but no image encoder. Keep
// registration, drawing, storage and task dispatch on the normal app path.
import { OffscreenCanvas } from "nsh";
import { start } from "../src/entry/start";

const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
OffscreenCanvas.prototype.convertToBlob = async function (options) {
  if (
    this.width !== 768 ||
    this.height !== 1365 ||
    options?.type !== "image/png" ||
    options.scale !== 1
  )
    throw Error("unexpected canvas");
  return new Blob([Uint8Array.from(atob(pixel), (c) => c.charCodeAt(0))], {
    type: "image/png",
  });
};
start();
