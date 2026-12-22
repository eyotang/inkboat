import { Canvas, computed, Text, View } from "nsh";
import { loginCodeSize, loginGrid } from "../state/qr";

export function LoginCode(p: { content: string }) {
  const grid = computed(() => loginGrid(p.content));
  const size = { width: loginCodeSize, height: loginCodeSize };
  return (
    <View class="items-center justify-center" style={size}>
      {grid().error ? (
        <Text class="text-center text-sm text-[#933b2f] dark:text-[#ffbeaa]">
          {grid().error}
        </Text>
      ) : (
        <Canvas
          testID="loginCode"
          accessibilityLabel="微信登录二维码"
          style={size}
          draw={(ctx) => {
            const { runs, step } = grid();
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, loginCodeSize, loginCodeSize);
            ctx.fillStyle = "#000000";
            for (const run of runs) ctx.fillRect(run.x, run.y, run.width, step);
          }}
        />
      )}
    </View>
  );
}
