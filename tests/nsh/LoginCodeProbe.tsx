import { mount, signal, View } from "nsh";
import { Window } from "nsh/desktop";
import { LoginCode } from "../../src/settings/LoginCode";
import { Action } from "../../src/ui/Action";

function Probe() {
  const content = signal("");
  return (
    <View class="gap-2 items-center p-4">
      <LoginCode content={content()} />
      <Action
        label="模拟二维码"
        run={() => content.set("https://example.invalid/scan?test=offline")}
      />
      <Action
        label="替换二维码"
        run={() =>
          content.set("weixin://sample/confirm?challenge=offline-example")
        }
      />
      <Action label="超长输入" run={() => content.set("x".repeat(513))} />
      <Action label="格式无效" run={() => content.set("invalid\nchallenge")} />
    </View>
  );
}
mount(() => <Window id="main">{Probe}</Window>);
