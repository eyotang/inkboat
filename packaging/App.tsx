import { Application } from "nsh/desktop";
import { CliModels, DesktopUpdater } from "inkboat-updater";
import { desktop } from "./src/platform/desktop";
// GTK and Win32 use the desktop workspace without AppKit-only modules.
import { start } from "./src/entry/start";
desktop.cli = CliModels;
desktop.updater = {
  route: DesktopUpdater.route,
  begin: DesktopUpdater.begin,
  receive: DesktopUpdater.receive,
  stop: DesktopUpdater.stop,
  install: DesktopUpdater.install,
  quit: () => Application.quit(),
};
start(undefined, "desktop");
