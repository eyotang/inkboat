import type { BookQuery, BookRecord } from "../core/bookSearch";
import type { WeixinChannel } from "../core/weixinChannel";
import type { Authorization, StudyReview } from "../core/providers";
import type { Chart, RankingRow } from "../core/charts";
import type { Task, Run } from "../core/writing";
import type { ToolStep, ToolReply } from "../core/bookTools";
import type { ModelParameters } from "../core/modelProfiles";

type InferenceConfig = ModelParameters & { authorize?: Authorization; cli?: import("../core/cliModels").CliRun };
type WritingConfig = InferenceConfig & {
  system?: string;
  recordBook?: { localBookId: number; name: string };
  workflowScene?: string;
};
export interface Services {
  searchBooks?: (
    query: BookQuery,
    page: number,
    signal: AbortSignal,
  ) => Promise<{rows: BookRecord[]; total: number}>;
  textList?: (code:string,signal:AbortSignal,authorize?:Authorization)=>Promise<string[]>;
  imageList?: (
    model: string,
    signal: AbortSignal,
    authorize?: Authorization,
    temporaryKey?:string,
  ) => Promise<string[]>;
  image?: (
    model: string,
    prompt: string,
    options: {
      scene: "character" | "world" | "cover";
      negativePrompt?: string;
      size?: string;
      quality?: string;
      signal?: AbortSignal;
      authorize?: Authorization;
      recordBook?: { localBookId: number; name: string };
    },
  ) => Promise<string>;
  synthesize?: import("../core/speech").Synthesize;
  weixin?: WeixinChannel;
  release?: (signal: AbortSignal) => Promise<string>;
  toolChat?: (
    model: string,
    text: string,
    steps: ToolStep[],
    signal: AbortSignal,
    options?: InferenceConfig,
    pi?: import("../core/pi").PiStep,
  ) => Promise<ToolReply>;
  models?: (compatible?: boolean) => Promise<string[]>;
  cover?: (
    prompt: string,
    size?: import("../core/cover").CoverSize,
    options?: { negativePrompt?: string; signal?: AbortSignal },
  ) => Promise<string>;
  streamLocal(
    model: string,
    input: string,
    chunk: (value: string) => void,
    signal: AbortSignal,
    options?: WritingConfig,
  ): Promise<Run>;
  runLocal(
    model: string,
    idea: string,
    task: Task,
    options?: WritingConfig & {
      studyReview?: StudyReview;
      signal?: AbortSignal;
    },
  ): Promise<Run>;
  qimao(
    girl: boolean,
    page: number,
    chart: Chart,
    signal?: AbortSignal,
  ): Promise<RankingRow[]>;
  fanqie?(source: string, signal?: AbortSignal): Promise<RankingRow[]>;
  qidian?(
    source: string,
    page: number,
    signal?: AbortSignal,
  ): Promise<RankingRow[]>;
  sound: {
    play(): void;
    set(value: number): Promise<void>;
    challenge?: {
      prepare(): void;
      play(cue: import("../core/challengeSound").ChallengeCue): void;
      release(): void;
    };
  };
}
