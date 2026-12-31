export interface StoragePort {
  keys?(): Promise<string[]>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export interface Disk {
  studyLock?: { enter(id: string, numbers: string): number; leave(token: number): void; active(): string };
  libraryLock?: { stamp?(): string; enter(): number; leave(owner: number): void };
  fingerprint(raw: string): string;
  fingerprintBytes(raw: Uint8Array): string;
  dataDir: string | null;
  storage: StoragePort;
  credentials?: StoragePort;
  atomic(path: string, data: string | Uint8Array): Promise<void>;
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
}
type Mode = "normal" | "maximized" | "fullScreen";
export interface Desktop extends Disk {
  // Only a newly created, still identical attachment may be retracted.
  writeSpark?(id: string, bytes: Uint8Array): Promise<((valid: () => boolean) => Promise<void>) | undefined>;
  memorySpeech?: import("../core/speechPlayer").MemorySpeech;
  audioWarning?(text: string): void;
  sparkOutput?: import("../core/sparkAudio").PcmPort;
  microphone?: {
    begin(): number;
    read(id: number): Uint8Array;
    stop(id: number): void;
    // Revoke and check release: 0 pending, 1 closed, 5 unconfirmed, 6 reset error after close.
    cancel(id: number): number;
  };
  scanStudy?: import("../core/studyScan").Scan;
  flushConfig?(): Promise<void>;
  cli?: import("../core/cliModels").CliBridge;
  updater?: {
    route?(): boolean;
    begin(current: string, expected: string): Promise<number>;
    receive(id: number): Promise<string>;
    stop(id: number): void;
    install(id: number): void;
    quit(): void;
  };
  saveSafetyZip?(folder:string,name:string,bytes:Uint8Array): Promise<void>;
  saveChapterSnapshots?(folder:string,batch:string,copies:number): Promise<string>;
  scanBackupFolder?(): Promise<string>;
  backupFolder?: {
    choose(current:string):Promise<string>;
    label(id:string):string;
    prepare(id:string):Promise<void>;
    read(id:string,name:string):Promise<string>;
    write(id:string,name:string,raw:string):Promise<void>;
    entries(id:string):Promise<string>;
    reveal(id:string):Promise<void>;
  };
  saveStudyMarkdown?(name:string, text:string):Promise<string | false>;
  saveRankCsv?(name:string, csv:string):Promise<boolean>;
  promptExtras?(root:string):Promise<Record<string,string>>;
  comparePromptExtra?(root:string,name:string,expected:string|null,text:string|null):Promise<boolean>;
  comparePromptFile?(id: string, expected: string | null, text: string): Promise<boolean>;
  removePiFile?(id: string, expected: string): Promise<void>;
  pi?: import("../core/pi").PiPort;
  measureDirectory?(): Promise<import("../core/space").DirectoryStats>;
  droppedSize(path: string): Promise<number>;
  ensureDirectory(path: string): Promise<void>;
  archiveEntries(
    path: string,
  ): Promise<{ slot: number; time: number; size: number; incremental?:boolean }[]>;
  restart?(): void | Promise<void>;
  onClosing(request: () => Promise<boolean>): void;
  openRankBook(target: import("../core/rankBook").RankBookTarget): void;
  pane(
    kind:
      | "pet"
      | "reference"
      | "phone"
      | "story"
      | import("../core/writingPanels").ReferenceTool,
    render: () => unknown,
    pet?: { width: number; height: number; onHide(): void },
    onClose?: () => void,
    title?: string,
    beforeClose?: () => boolean,
  ): {
    close(): void;
    resize(width: number, height: number): void;
    resetPosition?(): void;
    activateMain?(): void;
  };
  imageSize(src: string): Promise<{width: number; height: number}>;
  font(data: Uint8Array): Promise<{ family: string }>;
  rankFiles(): Promise<{ name: string; size: number; time: number }[]>;
  removeRank(entry: {
    name: string;
    size: number;
    time: number;
  }): Promise<void>;
  listVoices?(): Promise<string[]>;
  speak(
    text: string,
    voice: string,
    rate: number,
    pitch?: number,
    volume?: number,
  ): { done: Promise<boolean>; stop(): void };
  voiceCheck?(format:import("../core/sparkAudio").VoiceFormat):Promise<string>;
  playSpeech?(
    audio: import("../core/speech").SpeechAudio,
    rate: number,
    volume: number,
    progress?: (seconds: number) => void,
  ): { done: Promise<boolean>; stop(): void; receipt?(): import("../core/speechPlayer").SpeechReceipt; failure?(): number; released?(): boolean };
  scale(scale: number | "system"): void;
  scheme(theme: "system" | "light" | "dark"): void;
  window(): { contentWidth?(): number | undefined; close(): void; mode(): Mode; set(mode: Mode): void };
  pick(maxSize?: number): Promise<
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
  pickSkillFolder?(): Promise<
    {
      relativePath: string;
      size: number;
      file: { text(): Promise<string> } | null;
    }[]
  >;
  pickDatabaseFolder?(): Promise<
    {
      relativePath: string;
      size: number;
      file: { arrayBuffer(): Promise<ArrayBuffer> } | null;
    }[]
  >;
  buildDatabase?(
    directory: string,
    statements: Iterable<string>,
    assets: string[],
    verify: () => Promise<void>,
  ): Promise<void>;
  query(path: string, sql: string): Promise<Record<string, unknown>[]>;
  minute: number;
}
