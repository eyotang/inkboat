import { Sound } from "nsh";
import { typingSounds, typingWave } from "../core/typingSound";
import { challengeWave, type ChallengeCue } from "../core/challengeSound";
import gunshot from "../../assets/typing/gunshot.wav";
import dogBark from "../../assets/typing/dog.wav";

type Clip = Pick<Sound, "play" | "stop" | "dispose">;
type Load = (source: string | Uint8Array) => Promise<Clip>;

// These clips are independent of the selected typing sound. Do not wait on
// audio in the countdown, or play a delayed beep after typing has resumed.
export function createChallengeSound(
  load: Load = (source) => Sound.load(source),
) {
  const clips = new Map<ChallengeCue, Clip>();
  let generation = 0;
  return {
    prepare() {
      const id = ++generation;
      for (const cue of ["beep", "recover", "blast"] as const) {
        if (clips.has(cue)) continue;
        void load(challengeWave(cue))
          .then((clip) => {
            if (id === generation) clips.set(cue, clip);
            else clip.dispose();
          })
          .catch(() => {
            // No audio output or unsupported platform. The visual timer still runs.
          });
      }
    },
    play(cue: ChallengeCue) {
      if (cue === "recover") clips.get("blast")?.stop();
      clips.get(cue)?.play();
    },
    release() {
      generation++;
      for (const clip of clips.values()) {
        clip.stop();
        clip.dispose();
      }
      clips.clear();
    },
  };
}

export function createSound(
  load: Load = (source) => Sound.load(source),
  now = Date.now,
  random = Math.random,
) {
  let request = 0;
  let active:
    | { clip: Clip; interval: number; last: number; variable: boolean }
    | undefined;
  return {
    challenge: createChallengeSound(load),
    play() {
      if (!active) return;
      const t = now();
      if (t >= active.last && t - active.last < active.interval) return;
      active.last = t;
      if (active.variable)
        active.clip.play({ rate: 1 + (random() - 0.5) * 0.16 });
      else active.clip.play();
    },
    async set(tone: number) {
      const id = ++request;
      if (active) {
        active.clip.stop();
        active.clip.dispose();
        active = undefined;
      }
      const type = typingSounds.find((s) => s.tone === tone)?.value;
      if (!type || type === "none") return;
      // Samples are already trimmed and faded, so one decoded clip is
      // sufficient even when consecutive gunshots overlap.
      const source =
        type === "gunshot"
          ? gunshot
          : type === "dogBark"
            ? dogBark
            : typingWave(type);
      const clip = await load(source);
      if (id !== request) {
        clip.dispose();
        return;
      }
      active = {
        clip,
        interval: type === "dogBark" ? 500 : type === "gunshot" ? 50 : 0,
        variable: type === "crisp" || type === "drop",
        last: -Infinity,
      };
    },
  };
}
