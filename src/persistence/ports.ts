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
  scale(scale:number|"system"):void;
  scheme(theme: "system" | "light" | "dark"): void;
  window(): { mode(): Mode; set(mode: Mode): void };
  pick(): Promise<
    | {
        name: string;
        file: {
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
