export const chatModels = JSON.stringify([
  { code: "fixture", name: "青山", enabled: true, wait: 120, parameters: {} },
  { code: "unused", name: "已停用", enabled: false, wait: 120, parameters: {} },
  {
    code: "second",
    name: "远帆",
    enabled: true,
    wait: 120,
    parameters: { context: 32000 },
  },
]);
