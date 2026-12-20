import { Image } from "nsh";
import { dark } from "../ui/Action";
import home from "../../assets/desk/home.svg";
import books from "../../assets/desk/books.svg";
import agent from "../../assets/desk/agent.svg";
import clock from "../../assets/desk/clock.svg";
import bars from "../../assets/desk/bars.svg";
import audio from "../../assets/desk/audio.svg";
import trend from "../../assets/desk/trend.svg";
import bulb from "../../assets/desk/bulb.svg";
import layers from "../../assets/desk/layers.svg";
import prompt from "../../assets/desk/prompt.svg";
import model from "../../assets/desk/model.svg";
import save from "../../assets/desk/save.svg";
import bot from "../../assets/desk/bot.svg";
import message from "../../assets/desk/message.svg";
import sync from "../../assets/desk/sync.svg";
import write from "../../assets/desk/write.svg";
import study from "../../assets/desk/study.svg";
import image from "../../assets/desk/image.svg";
import note from "../../assets/desk/note.svg";
import search from "../../assets/desk/search.svg";
import plus from "../../assets/desk/plus.svg";
import contents from "../../assets/desk/contents.svg";
import type from "../../assets/desk/type.svg";
import focus from "../../assets/desk/focus.svg";
import sliders from "../../assets/desk/sliders.svg";
import right from "../../assets/desk/right.svg";
import tools from "../../assets/desk/tools.svg";
const icons = {
  home,
  books,
  agent,
  clock,
  bars,
  audio,
  trend,
  bulb,
  layers,
  prompt,
  model,
  save,
  bot,
  message,
  sync,
  write,
  study,
  image,
  note,
  search,
  plus,
  contents,
  type,
  focus,
  sliders,
  right,
  tools,
};
export type IconName = keyof typeof icons;
export function Glyph(p: { name: IconName; size?: number; color?: string }) {
  return (
    <Image
      src={icons[p.name]}
      style={{
        width: p.size ?? 17,
        height: p.size ?? 17,
        tintColor: p.color ?? (dark() ? "#c7d8d2" : "#666055"),
      }}
    />
  );
}
