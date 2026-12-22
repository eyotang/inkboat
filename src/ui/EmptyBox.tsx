import { Image } from "nsh";
import emptyChat from "../../assets/desk/emptyChat.svg";
import { dark } from "./Action";

export function EmptyBox(p: { testID?: string }) {
  return (
    <Image
      src={emptyChat}
      testID={p.testID}
      style={{
        width: 60,
        height: 65,
        objectFit: "contain",
        opacity: dark() ? 0.45 : 1,
      }}
    />
  );
}
