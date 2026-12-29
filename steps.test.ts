import { expect, test } from "bun:test";
import type { SessionWork, WorkCommit, WorkStretch, WorkTokens } from "floon";
import { type Step, says, sittingsOf, stepsOf, totalOf } from "./steps";

const MINUTE = 60_000;

const tokens = (model: string, input: number): WorkTokens => ({
  model,
  requests: 1,
  input,
  cache_read: 0,
  cache_write: 0,
  cache_write_hour: 0,
  output: 0,
});
const stretch = (from: number, to: number, more: Partial<WorkStretch> = {}): WorkStretch => ({
  began: from * MINUTE,
  ended: to * MINUTE,
  tokens: [tokens("known", 1)],
  ...more,
});
const commit = (at: number, by_agent = true): WorkCommit => ({ id: `c${at}`, at: at * MINUTE, message: "Fix", lines: 1, by_agent });
const of = (work: Partial<SessionWork>, state: "idle" | "working" | "needs_input" = "idle", now = 0): Step[] =>
  stepsOf(
    { stretches: [], commits: [], ...work },
    { agent: "codex", state, now: now * MINUTE, priceOf: (_, { model, input }) => (model === "known" ? input : undefined) },
  );

test("a step is a prompt and all that came of it", () => {
  const steps = of({
    stretches: [
      stretch(0, 2, { prompt: "Fix it\n", files: ["/a"], headings: ["What"] }),
      stretch(2, 5, { files: ["/b", "/a"], headings: ["Why"] }),
      stretch(9, 10, { prompt: "Go on" }),
    ],
    commits: [commit(2), commit(6, false), commit(10)],
  });
  expect(steps.map(({ prompt, time, cost, files, headings, commits }) => [prompt, time / MINUTE, cost, files, headings, commits.map(({ id }) => id)])).toEqual([
    ["Fix it", 5, 2, ["/a", "/b"], ["What", "Why"], ["c2"]],
    ["Go on", 1, 1, [], [], ["c10"]],
  ]);
  expect(totalOf(steps)).toEqual({ time: 6 * MINUTE, cost: 3 });
});

test("the same prompt is told apart by how many later ones say it", () => {
  const steps = of({ stretches: [0, 1, 2, 3].map((at) => stretch(at, at + 1, { prompt: at === 1 ? "no" : "yes" })) });
  expect(steps.map(({ later }) => later)).toEqual([2, 0, 1, 0]);
});

test("the last one counts up while the agent works", () => {
  const stretches = [stretch(0, 2, { prompt: "Go" })];
  expect(of({ stretches }, "working", 7)[0]).toMatchObject({ time: 7 * MINUTE, state: "working" });
  expect(of({ stretches }, "needs_input", 7)[0]).toMatchObject({ time: 2 * MINUTE, state: "needs_input" });
});

test("a prompt is there as soon as it is sent, but no command of the agent's program", () => {
  const begun = { at: 3 * MINUTE, prompt: "And now?" };
  expect(of({ stretches: [stretch(0, 2, { prompt: "Go" })], begun }, "working", 4).at(-1)).toMatchObject({ prompt: "And now?", time: MINUTE });
  expect(of({ begun: { at: 3, prompt: "/model" } })).toEqual([]);
});

test("without the price of a model a step has no cost", () => {
  const steps = of({ stretches: [stretch(0, 1, { prompt: "a", tokens: [tokens("other", 1), tokens("known", 1)] }), stretch(1, 2, { prompt: "b" })] });
  expect(steps.map(({ cost }) => cost)).toEqual([undefined, 1]);
  expect(totalOf(steps).cost).toBe(1);
  expect(totalOf(steps.slice(0, 1)).cost).toBeUndefined();
});

test("steps are apart where the user was away", () => {
  const steps = of({ stretches: [stretch(0, 50, { prompt: "a" }), stretch(100, 101, { prompt: "b" }), stretch(161, 162, { prompt: "c" })] });
  expect(sittingsOf(steps).map((steps) => steps.length)).toEqual([2, 1]);
});

test("what was asked before the terminal begins is not there", () => {
  const stretches = [stretch(0, 1, { prompt: "a" }), stretch(2, 3, { prompt: "b" })];
  expect(of({ stretches, shown_since: 2 * MINUTE }).map(({ shown }) => shown)).toEqual([false, true]);
  expect(of({ stretches }).every(({ shown }) => shown)).toBe(true);
});

test("a search finds all its words, wherever they stand", () => {
  const [step] = of({ stretches: [stretch(0, 1, { prompt: "Fix the Login\nand the tests" })] });
  expect(says(step!, "tests login")).toBe(true);
  expect(says(step!, "login page")).toBe(false);
});
