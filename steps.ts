// A session as steps: a prompt, and all that came of it until the next one.

import type { AgentKind, AgentState, SessionWork, WorkCommit, WorkStretch, WorkTokens } from "floon";

export interface Step {
  /** Names it, also once there are more. */
  key: string;
  /** What the user asked; empty for an image alone, or where the agent began by itself. */
  prompt: string;
  /** How many later ones ask the same, word for word. */
  later: number;
  /** In milliseconds since 1970. */
  began: number;
  /** How long the agent worked, without the time it waited. */
  time: number;
  tokens: WorkTokens[];
  /** In dollars; none where the price of a model is not known. */
  cost?: number;
  /** Those the agent changed. */
  files: string[];
  /** Those in what it answered. */
  headings: string[];
  /** Those the agent made. */
  commits: WorkCommit[];
  /** For the last one: whether the agent is still at it. */
  state: AgentState;
  /** Whether the terminal may still show it. */
  shown: boolean;
}

export interface Known {
  agent: AgentKind;
  state: AgentState;
  priceOf: (agent: AgentKind, tokens: WorkTokens) => number | undefined;
  now?: number;
}

/** The steps of a session, in order. */
export function stepsOf({ stretches: done, begun, commits, shown_since }: SessionWork, { agent, state, priceOf, now = Date.now() }: Known): Step[] {
  const steps: Step[] = [];
  // It thinks about its prompt; an idle one has only been told a command, such as `/model`.
  const thinks = begun && state !== "idle" ? [{ began: begun.at, ended: begun.at, prompt: begun.prompt, tokens: [] }] : [];
  const stretches: WorkStretch[] = [...done, ...thinks];
  for (const { began, ended, prompt, tokens, files = [], headings = [] } of stretches) {
    let step = steps.at(-1);
    if (!step || typeof prompt === "string") {
      step = { key: String(began), prompt: prompt?.trim() ?? "", later: 0, began, time: 0, tokens: [], files: [], headings: [], commits: [], state: "idle", shown: began >= (shown_since ?? 0) };
      steps.push(step);
    }
    step.time += ended - began;
    step.tokens.push(...tokens);
    step.headings.push(...headings);
    for (const file of files) if (!step.files.includes(file)) step.files.push(file);
  }
  const last = steps.at(-1);
  if (last) {
    last.state = state;
    // What it does now is written down once it is done.
    if (state === "working") last.time += Math.max(now - stretches.at(-1)!.ended, 0);
  }
  for (const commit of commits.filter(({ by_agent }) => by_agent)) {
    steps.findLast(({ began }) => began <= commit.at)?.commits.push(commit);
  }
  const said = new Map<string, number>();
  for (const step of steps.toReversed()) {
    step.later = said.get(step.prompt) ?? 0;
    said.set(step.prompt, step.later + 1);
    step.cost = costOf(step.tokens, (tokens) => priceOf(agent, tokens));
  }
  return steps;
}

/** What `tokens` cost together; nothing where that of some is not known. */
function costOf(tokens: WorkTokens[], priceOf: (tokens: WorkTokens) => number | undefined): number | undefined {
  let sum = 0;
  for (const some of tokens) {
    const cost = priceOf(some);
    if (cost === undefined) return undefined;
    sum += cost;
  }
  return sum;
}

export interface Total {
  time: number;
  cost?: number;
}

/** What `steps` took together. */
export function totalOf(steps: Step[]): Total {
  const priced = steps.filter(({ cost }) => cost !== undefined);
  return {
    time: steps.reduce((sum, { time }) => sum + time, 0),
    ...(priced.length && { cost: priced.reduce((sum, { cost }) => sum + cost!, 0) }),
  };
}

/** After so long without a prompt, the user sat down to it again. */
const AWAY = 60 * 60 * 1000;

/** `steps`, apart where the user was away in between. */
export function sittingsOf(steps: Step[]): Step[][] {
  const sittings: Step[][] = [];
  for (const step of steps) {
    const before = sittings.at(-1)?.at(-1);
    if (before && step.began - (before.began + before.time) < AWAY) sittings.at(-1)!.push(step);
    else sittings.push([step]);
  }
  return sittings;
}

/** Whether `step` says all the words of `search`. */
export function says(step: Step, search: string): boolean {
  const prompt = step.prompt.toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => prompt.includes(word));
}
