import { Button, Tooltip } from "nsh/base";
import { feedback } from "./Action";
import { Glyph } from "./Glyph";

export function SidebarToggle(p: {
  testID: string;
  label: string;
  color: string;
  toggle: () => void;
  position?: string;
}) {
  return (
    <Button
      testID={p.testID}
      accessibilityLabel={p.label}
      tooltip={<Tooltip>{p.label}</Tooltip>}
      onPress={p.toggle}
      class={
        (p.position ?? "") +
        " w-9 h-9 items-center justify-center rounded-md hover:bg-[#90795a12]" +
        feedback
      }
    >
      <Glyph name="sidebar" size={18} color={p.color} />
    </Button>
  );
}
