import { Image } from "nsh";
import { Glyph } from "./Glyph";
import kimi from "../../assets/providers/kimi.svg";
import openai from "../../assets/providers/openai.svg";
import deepseek from "../../assets/providers/deepseek.png";
import minimax from "../../assets/providers/minimax.png";
import aliyun from "../../assets/providers/tongyi.svg";
import volcengine from "../../assets/providers/volcengine.png";
import bigmodel from "../../assets/providers/bigmodel.png";
import siliconflow from "../../assets/providers/siliconflow.png";
import openrouter from "../../assets/providers/openrouter.png";
import gemini from "../../assets/providers/gemini.svg";
import claude from "../../assets/providers/claude.svg";
import xai from "../../assets/providers/xai.svg";
import local from "../../assets/providers/local.svg";

const icons = {
  kimi,
  codexcli: openai,
  claudecli: claude,
  cursorcli: local,
  openai,
  deepseek,
  minimax,
  aliyun,
  volcengine,
  bigmodel,
  siliconflow,
  openrouter,
  gemini,
  gemini_openai: gemini,
  claude,
  xai,
  local,
};
export function ProviderIcon(p: { provider: string; size?: number }) {
  return Object.hasOwn(icons, p.provider) ? (
    <Image
      src={icons[p.provider as keyof typeof icons]}
      style={{
        width: p.size ?? 22,
        height: p.size ?? 22,
        objectFit: "contain",
      }}
    />
  ) : (
    <Glyph name="plus" size={p.size ?? 16} color="#7a3028" />
  );
}
