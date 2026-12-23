import { platform } from "nsh";

// Let macOS choose its native UI font for each script, including PingFang
// for simplified Chinese. Keep the existing desktop fallback elsewhere.
export const interfaceFont = platform.os === "macos" ? undefined : "Songti SC";
