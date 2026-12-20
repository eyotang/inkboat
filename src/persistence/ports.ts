export interface StoragePort {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export interface Disk {
  fingerprint(raw: string): string;
  dataDir: string | null;
  storage: StoragePort;
  atomic(path: string, data: string | Uint8Array): Promise<void>;
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
}
type Mode = "normal" | "maximized" | "fullScreen";
export interface Desktop extends Disk {
  ensureDirectory(path:string):Promise<void>;
  archiveEntries(path:string):Promise<{slot:number,time:number,size:number}[]>;
  onClosing(request:()=>Promise<boolean>):void;
  pane(
    kind: "pet" | "reference" | "phone",
    render: () => unknown,
  ): { close(): void; resize(width: number, height: number): void };
  font(data: Uint8Array): Promise<{ family: string }>;
  rankFiles(): Promise<{ name: string; size: number; time: number }[]>;
  removeRank(entry: {
    name: string;
    size: number;
    time: number;
  }): Promise<void>;
  speak(
    text: string,
    voice: string,
    rate: number,
  ): { done: Promise<boolean>; stop(): void };
  scale(scale: number | "system"): void;
  scheme(theme: "system" | "light" | "dark"): void;
  window(): { close():void; mode(): Mode; set(mode: Mode): void };
  pick(): Promise<
    | {
        name: string;
        file: {
          size?: number;
          text(): Promise<string>;
          arrayBuffer(): Promise<ArrayBuffer>;
        } | null;
      }
    | undefined
  >;
  reveal(path: string): Promise<void>;
  query(path: string, sql: string): Promise<Record<string, unknown>[]>;
  minute: number;
}
