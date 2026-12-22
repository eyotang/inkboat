import { Image } from "nsh";
import book from "../../assets/desk/rank-book.svg";
import calendar from "../../assets/desk/rank-calendar-days.svg";
import cloud from "../../assets/desk/rank-cloud-arrow-down.svg";
import fire from "../../assets/desk/rank-fire.svg";
import cat from "../../assets/desk/rank-cat.svg";
import pie from "../../assets/desk/rank-chart-pie.svg";

import pin from "../../assets/desk/rank-pin.svg";
import close from "../../assets/desk/close.svg";

const icons = { pin, close, book, calendar, cloud, fire, cat, pie };
export function RankIcon(p: {
  name: keyof typeof icons;
  color: string;
  size?: number;
}) {
  return (
    <Image
      src={icons[p.name]}
      style={{
        width: p.size ?? 14,
        height: p.size ?? 14,
        objectFit: "contain",
        tintColor: p.color,
      }}
    />
  );
}
