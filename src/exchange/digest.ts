import { sha256 } from "../../vendor/codec.mjs";
export const digest = (bytes: Uint8Array) =>
  Array.from(sha256(bytes), (v) => v.toString(16).padStart(2, "0")).join("");
