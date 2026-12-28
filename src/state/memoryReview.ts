import { cleanup, effect, untracked } from "nsh";
import { dueReview, reviewMemory, type MemoryReview } from "../core/memoryReview";
import type { Session } from "./session";

export function createMemoryReview(session: Session, blocked: () => boolean) {
  const state=()=>session.data().memoryReview;
  const available=()=>session.ready() && !session.failed() && !session.loading() &&
    !session.conflict() && !session.resolving() && !blocked();
  function check(hours:MemoryReview["hours"]=state()?.hours ?? 0){
    if (!available()) return false;
    const next=reviewMemory(session.data(),hours,Date.now());
    session.edit(()=>{ session.data().memoryReview=next; });
    return true;
  }
  function tick() {
    if (available() && dueReview(state(),Date.now())) check();
  }
  effect(()=>{
    if(session.ready() && !session.loading()) untracked(tick);
  });
  const clock=setInterval(tick,60000);
  cleanup(()=>clearInterval(clock));
  return {state,check,available};
}
