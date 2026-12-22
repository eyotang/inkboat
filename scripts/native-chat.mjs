import { nativePreview } from "./native-preview.mjs";
nativePreview({
  id: "chat",
  folder: "chat-preview",
  host: "Screen",
  scenario: "Chat",
  support: ["editingBook.ts", "chatBook.ts"],
  names:
    "empty messages history hover rename blank renamed switch fresh unselected message-confirm cancel removed session-confirm deleted current-confirm cleared remaining blur reopened sorted".split(
      " ",
    ),
});
