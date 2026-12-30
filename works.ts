// What floon knows of the work in a session: read once somebody looks at it,
// and again as it goes on.

import { type AgentState, FloonError, type SessionWork, floon } from "floon";
import type { Watched } from "./watched";

/** One whose agent works is read again after this. */
const AGAIN = 1500;
/** Sooner right after it began or ended, as it writes that down a moment later. */
export const SOON = 400;
/** One with tokens floon has no price for yet: it fetches the prices when it first needs them. */
const UNPRICED = 60_000;
/** Sessions kept, those looked at last. */
const KEPT = 10;

interface Kept {
  work: SessionWork;
  /** How it was when it was read, since when, and when that was. */
  state: AgentState;
  since: number;
  updated: number;
  read: number;
}

const NOTHING: SessionWork = { stretches: [], commits: [] };

export class Works {
  private kept = new Map<string, Kept>();
  private reading = new Map<string, Promise<SessionWork>>();

  async of(watched: Watched): Promise<SessionWork> {
    if (!watched.session) return NOTHING;
    const key = `${watched.agent} ${watched.session}`;
    const kept = this.kept.get(key);
    if (kept && !isOld(kept, watched)) return kept.work;
    const reading = this.reading.get(key) ?? this.read(key, watched).finally(() => this.reading.delete(key));
    this.reading.set(key, reading);
    return reading;
  }

  private async read(key: string, { project, agent, session, state, updated }: Watched): Promise<SessionWork> {
    const read = Date.now();
    let work = NOTHING;
    try {
      work = await floon.call("agent.read_work", { project, agent, session: session! });
    } catch (error) {
      // An agent writes the first line of a session a little after it began.
      if (!(error instanceof FloonError && error.kind === "not_found")) throw error;
    }
    // The latest at the end.
    const before = this.kept.get(key);
    this.kept.delete(key);
    this.kept.set(key, { work, state, since: before?.state === state ? before.since : read, updated, read });
    for (const old of [...this.kept.keys()].slice(0, -KEPT)) this.kept.delete(old);
    return work;
  }
}

function isOld({ work, state, since, updated, read }: Kept, now: Watched): boolean {
  if (state !== now.state) return true;
  const ago = Date.now() - read;
  if (read - since < 2 * SOON && ago >= SOON) return true;
  if (now.state !== "idle") return ago > AGAIN;
  if (ago > UNPRICED && work.stretches.some(({ tokens }) => tokens.some(({ cost }) => cost == null))) return true;
  // Its last words are written as it ends its turn, which floon may see first.
  return updated !== now.updated || (read < now.updated * 1000 + 2 * AGAIN && ago > AGAIN);
}
