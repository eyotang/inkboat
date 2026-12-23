type Cell = string | Uint8Array | number;
export interface Database {
  run(sql: string, args?: Cell[]): Database;
  exec(sql: string, args?: Cell[]): { values: Cell[][] }[];
  export(): Uint8Array;
  close(): void;
}
export function sqlite(): Promise<{
  Database: new (bytes?: Uint8Array) => Database;
}>;
export function encode(value: unknown): Uint8Array;
export function decode(bytes: Uint8Array): unknown;
