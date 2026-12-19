import type { Chart, RankingRow } from "../core/charts";
import type { Task, Run } from "../core/writing";

export interface Services {
  runLocal(model: string, idea: string, task: Task): Promise<Run>;
  qimao(girl: boolean, page: number, chart: Chart): Promise<RankingRow[]>;
  sound: { play(): void; set(value: number): Promise<void> };
}
