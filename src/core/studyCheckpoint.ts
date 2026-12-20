export type StudyWork = {
  key: string;
  state: "pending" | "invalid" | "unavailable";
};
export function validateStudyWork(work: StudyWork | undefined) {
  if (work === undefined) return;
  if (
    !work ||
    typeof work.key !== "string" ||
    !/^[a-f0-9]{64}$/.test(work.key) ||
    !["pending", "invalid", "unavailable"].includes(work.state)
  )
    throw Error("拆书进度记录异常");
}
