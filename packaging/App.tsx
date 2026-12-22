// GTK and Win32 use the desktop workspace without AppKit-only modules.
import { start } from "./src/entry/start";
start(undefined, "desktop");
