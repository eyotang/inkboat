import { cleanup } from "nsh";
import { Application, currentWindow } from "nsh/desktop";
export function onClosing(request: () => Promise<boolean>) {
  const win = currentWindow();
  let closing: Promise<boolean> | null = null;
  function decide() {
    closing ??= request().finally(() => {
      closing = null;
    });
    return closing;
  }
  win.set({ closeOnPress: false });
  cleanup(
    win.on("closePress", async () => {
      if (await decide()) win.close();
    }),
  );
  cleanup(
    Application.on("quitRequest", async () => {
      if (await decide()) Application.quit();
      else Application.cancelQuitRequest();
    }),
  );
}
export function closeWindow() {
  currentWindow().close();
}
