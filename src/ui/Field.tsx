import { signal } from "nsh";
import { Input } from "nsh/base";
import { dark } from "./Action";
export function Field(p: {
  testID: string;
  placeholder: string;
  value: string;
  change: (value: string) => void;
  masked?: boolean;
  grow?: boolean;
}) {
  const focused = signal(false);
  return (
    <Input
      class={p.grow ? "flex-1 h-10 px-2 rounded" : "h-10 px-2 rounded"}
      testID={p.testID}
      masked={p.masked}
      placeholder={p.placeholder}
      value={p.value}
      onFocus={() => focused.set(true)}
      onBlur={() => focused.set(false)}
      style={{
        backgroundColor: dark() ? "#20393a" : "#ffffff",
        color: dark() ? "#faf7ef" : "#282621",
        placeholderColor: dark() ? "#c8d6d3" : "#595951",
        borderWidth: 1,
        borderColor: focused()
          ? dark()
            ? "#ffc4aa"
            : "#a63324"
          : dark()
            ? "#728f8b"
            : "#8a8880",
      }}
      onChange={(e) => p.change(e.value)}
    />
  );
}
