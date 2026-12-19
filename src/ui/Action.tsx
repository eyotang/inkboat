import { colorScheme, Text } from "nsh";
import { Button } from "nsh/base";
export const dark = () => colorScheme() === "dark";
export function Action(p: { label: string; run: () => void }) {
  return (
    <Button class="py-2 px-1" onPress={() => p.run()}>
      <Text class="text-sm text-[#504c44] dark:text-[#d8d6ca]">{p.label}</Text>
    </Button>
  );
}
