import type { Chart, RankingRow } from "../core/charts";
import type { Task, Run } from "../core/writing";

export interface Services {
  models?: (compatible?:boolean) => Promise<string[]>;
  cover?: (prompt: string) => Promise<string>;
  streamLocal(
    model: string,
    input: string,
    chunk: (value: string) => void,
    signal: AbortSignal,
  ): Promise<Run>;
  runLocal(model: string, idea: string, task: Task): Promise<Run>;
  qimao(girl: boolean, page: number, chart: Chart): Promise<RankingRow[]>;
  sound: { play(): void; set(value: number): Promise<void> };
}
