import type { ApplicationState } from "../state/application";
import { View, Image, windowSize } from "nsh";
export function Paper(p: { app: ApplicationState }) {
  const prefs = p.app.desk.prefs;
  return (
    <View
      class="absolute inset-0 overflow-hidden"
      style={{ pointerEvents: "none" }}
    >
      {prefs().paper ? (
        <Image
          testID="paperImage"
          class="absolute inset-0"
          style={{ opacity: 0.14, objectFit: "cover" }}
          src={prefs().paper}
        />
      ) : null}
      {prefs().grid ? (
        <View testID="paperGrid" class="absolute inset-0">
          {Array.from(
            {
              length: Math.ceil(
                windowSize().height /
                  (prefs().lineHeight * (prefs().scale || 1)),
              ),
            },
            (_, n) => (
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top:
                    (n + 1) * (prefs().lineHeight * (prefs().scale || 1)) - 1,
                  height: 1,
                  backgroundColor: "#858f8a40",
                }}
              />
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}
export function Pulse(p: { app: ApplicationState }) {
  const g = p.app.paper.glow;
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "none" }}>
      {g() && p.app.desk.prefs().pulse ? (
        <View
          testID="caretPulse"
          style={{
            pointerEvents: "none",
            position: "absolute",
            left: g()!.x - 3,
            top: g()!.y,
            width: 8,
            height: g()!.height,
            backgroundColor: "#3fa79750",
          }}
        />
      ) : null}
    </View>
  );
}
