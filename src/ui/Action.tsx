import { colorScheme, Text } from "nsh";
import { Button } from "nsh/base";

export const dark = () => colorScheme() === "dark";

type Tone = "normal" | "primary" | "danger" | "destructive";
type State = { tone?: Tone; selected?: boolean; disabled?: boolean };

// Navigation and content rows share keyboard feedback without becoming commands.
export const feedback =
  " active:opacity-70 focus-visible:ring-2 focus-visible:ring-[#ad452f] dark:focus-visible:ring-[#ffbd96]";

const surfaces = {
  normal: "bg-[#fffefa] border-[#c9c5b9] hover:bg-[#f0eee6] hover:border-[#9a998d] dark:bg-[#383631] dark:border-[#625c52] dark:hover:bg-[#484239] dark:hover:border-[#928678]",
  primary: "bg-[#7a3028] border-[#7a3028] hover:bg-[#62241e] dark:bg-[#9f472f] dark:border-[#bd7459] dark:hover:bg-[#b3573d]",
  selected: "bg-[#f1e2d8] border-[#ad6a52] hover:bg-[#ead2c4] dark:bg-[#57382e] dark:border-[#ce8c70] dark:hover:bg-[#6b4837]",
  danger: "bg-[#fff6f2] border-[#da9f91] hover:bg-[#fbe6dd] dark:bg-[#432f2d] dark:border-[#a66455] dark:hover:bg-[#573931]",
  destructive: "bg-[#a43524] border-[#a43524] hover:bg-[#852619] dark:bg-[#a0392a] dark:border-[#dc816e] dark:hover:bg-[#852619]",
  disabled: "bg-[#eeede8] border-[#dedbd1] dark:bg-[#322f2b] dark:border-[#504c45]",
};
const inks = {
  normal: "text-[#494137] dark:text-[#eee7db]",
  primary: "text-white font-bold",
  selected: "text-[#773228] dark:text-[#ffd7c8] font-bold",
  danger: "text-[#992e1f] dark:text-[#ffbaa7]",
  destructive: "text-white font-bold",
  disabled: "text-[#7e7c73] dark:text-[#a69f95]",
};
const variant = (s: State) =>
  s.disabled ? "disabled" : s.selected ? "selected" : s.tone ?? "normal";
export const surface = (s: State) =>
  "rounded-md border " + surfaces[variant(s)] + (s.disabled ? "" : feedback);
export const ink = (s: State) => "text-sm " + inks[variant(s)];

type ActionProps = State & {
  label: string;
  testID?: string;
  run: () => void;
  compact?: boolean;
  row?: boolean;
  fieldHeight?: boolean;
};
export function Action(p: ActionProps) {
  return (
    <Button
      testID={p.testID}
      class={surface(p) +
        (p.row ? " self-stretch" : " items-center justify-center") +
        (p.fieldHeight ? " px-3 min-h-10" : p.compact ? " px-2 py-1.5 min-h-8" : " px-3 py-[7px] min-h-9")}
      selected={p.selected}
      disabled={p.disabled}
      onPress={() => p.run()}
    >
      <Text class={ink(p)}>{p.label}</Text>
    </Button>
  );
}
