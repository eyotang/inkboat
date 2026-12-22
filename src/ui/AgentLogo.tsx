import { Image } from "nsh";
import { dark } from "./Action";
import mark from "../../assets/brand/inkboat-mark.svg";
import reverse from "../../assets/brand/inkboat-mark-reverse.svg";
import small from "../../assets/brand/inkboat-mark-small.svg";
import smallReverse from "../../assets/brand/inkboat-mark-small-reverse.svg";

export function AgentLogo(p: { size?: number }) {
  const size = p.size ?? 40;
  return (
    <Image
      src={
        size <= 24 ? (dark() ? smallReverse : small) : dark() ? reverse : mark
      }
      style={{ width: size, height: size, objectFit: "contain" }}
    />
  );
}
