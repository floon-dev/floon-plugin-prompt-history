import { expect, test } from "bun:test";
import type { Row } from "floon";
import { told } from "./commands";
import { details } from "./details";
import type { Step } from "./steps";
import { type Choices, outline } from "./view";
import type { Watched } from "./watched";

const TEN = new Date(2026, 5, 2, 10).getTime();
const MINUTE = 60_000;
const watched: Watched = { project: 1, root: "/shop", pane: 1, agent: "claude_code", state: "idle", session: "s", updated: 0 } as unknown as Watched;
const step = (key: string, prompt: string, more: Partial<Step> = {}): Step => ({
  key,
  prompt,
  later: 0,
  began: TEN,
  time: MINUTE,
  state: "idle",
  shown: true,
  tokens: [],
  cost: 0.5,
  files: [],
  headings: [],
  commits: [],
  ...more,
});

/** The rows and texts of the panel, the lists one after the other. */
function shown(steps: Step[], choices: Partial<Choices> = {}, more: { costs?: boolean; now?: number } = {}) {
  const chosen = new Map<string, Choices>([["s", { search: "", newest: 0, ...choices, ...(choices.newest === undefined && { newest: Number.MAX_SAFE_INTEGER }) }]]);
  const parts = [outline({ watched, steps, costs: true, now: TEN, ...more }, chosen)].flat(9) as any[];
  const headings = parts.filter((part) => part?.type === "heading");
  return {
    chosen,
    times: headings.filter(({ level }) => level).map(({ text }) => text),
    headings: headings.filter(({ level }) => !level).map(({ text, detail, expanded }) => [text, detail, expanded].filter((said) => said !== undefined)),
    fold: (day: string) => parts.find((part) => part?.text === day).action(),
    follows: parts.filter((part) => part?.type === "list").map(({ follow }) => follow),
    texts: parts.filter((part) => part?.type === "text").map(({ text }) => text),
    search: parts.find((part) => part?.type === "filters")?.search,
    rows: parts.flatMap((part): Row[] => (part?.type === "list" ? part.rows : [])),
  };
}

test("each prompt is a row in the order of the terminal, and only the one at work tells more", () => {
  const steps = [
    step("a", "Make the\ncheckout shorter", { files: ["/shop/a", "/shop/b"], commits: [{ id: "c", at: TEN, message: "Shorter", lines: 1, by_agent: true }] }),
    step("b", "Fix all of it", { state: "working", time: 11_000, cost: undefined }),
  ];
  const told = (choices?: Partial<Choices>) => shown(steps, choices).rows.map(({ title, detail, amount }) => [title, detail, (amount as { text: string } | undefined)?.text]);
  expect(shown(steps).headings[0]).toEqual(["Claude Code", "2 prompts · $0.50"]);
  expect(told()).toEqual([
    ["Make the checkout shorter", undefined, "$0.50"],
    ["Fix all of it", "working · 11 s", "–"],
  ]);
  expect(told({ open: "a" })[0]).toEqual(["Make the checkout shorter", "10:00 · 1 min · 2 files ✓", "$0.50"]);
});

test("the cost stands beside each prompt or beside none, and all look the same", () => {
  const steps = [step("a", "yes", { cost: 0 }), step("b", "Make it shorter", { cost: 90 }), step("c", "c")];
  const costs = (costs: boolean, of = steps) => shown(of, {}, { costs }).rows.map(({ amount }) => (amount as { text: string } | undefined)?.text);
  expect(costs(true)).toEqual(["$0.00", "$90.00", "$0.50"]);
  expect(costs(false)).toEqual([undefined, undefined, undefined]);
  // A model that costs nothing, or whose price nobody tells.
  expect(costs(true, [step("a", "a", { cost: undefined })])).toEqual([undefined]);
  const looks = shown(steps).rows.map(({ tone, amount }) => [tone, (amount as { tone: string }).tone]);
  expect(new Set(looks.map(String)).size).toBe(1);
});

test("a time stands where the user sat down to it again", () => {
  const steps = [step("a", "a"), step("b", "b", { began: TEN + 30 * MINUTE, time: 60 * MINUTE }), step("c", "c", { began: TEN + 100 * MINUTE }), step("d", "d", { began: TEN + 200 * MINUTE })];
  expect(shown(steps).times).toEqual(["10:00", "13:20"]);
  expect(shown(steps, { search: "d" }).times).toEqual([]);
});

test("a prompt the terminal no longer has opens and says so", async () => {
  const gone = [step("a", "a", { shown: false, headings: ["Done"] })];
  const { rows, chosen } = shown(gone);
  expect([await (rows[0]!.action as () => unknown)(), Object.keys(rows[0]!.actions!)]).toEqual([undefined, ["Show details", "Copy prompt"]]);
  const [row, label, heading] = shown(gone, chosen.get("s")).rows;
  expect([row!.expanded, label!.title, heading!.title, heading!.action]).toEqual([true, "Not in the terminal", "Done", undefined]);
  // Looked for in vain, it says the same, until it is chosen again.
  const titles = (choices: Partial<Choices>) => shown([step("a", "a")], choices).rows.map(({ title }) => title);
  expect(titles({ open: "a", gone: true })).toEqual(["a", "Not in the terminal"]);
  expect(titles({ open: "a" })).toEqual(["a"]);
});

test("a prompt just sent opens by itself, once, in place of what was open", () => {
  const yesterday = step("a", "a", { began: TEN - 24 * 60 * MINUTE });
  const seen = shown([yesterday, step("b", "b")], { open: "a", newest: TEN, day: { open: new Date(yesterday.began).toDateString(), last: new Date(TEN).toDateString() } });
  expect(seen.chosen.get("s")!.open).toBe("a");
  const steps = [yesterday, step("b", "b"), step("c", "c", { began: TEN + MINUTE, state: "working" })];
  const now = shown(steps, seen.chosen.get("s"));
  expect(now.rows.map(({ title, expanded }) => [title, expanded])).toEqual([["b", false], ["c", true]]);
  (now.rows[1]!.fold as () => void)();
  expect(shown(steps, now.chosen.get("s")).rows.map(({ expanded }) => expanded)).toEqual([false, false]);
  // One taken back is no reason to open the one before.
  expect(shown(steps.slice(0, 2), now.chosen.get("s")).rows.map(({ expanded }) => expanded)).toEqual([false]);
});

test("in a session not seen before, only a prompt at work is open", () => {
  const first = (state: Step["state"]) => {
    const parts = [outline({ watched, steps: [step("a", "a", { state })], costs: true, now: TEN }, new Map())].flat(9) as any[];
    return parts.find(({ type }) => type === "list").rows[0].expanded;
  };
  expect([first("idle"), first("working")]).toEqual([false, true]);
});

test("one day is open: the last one, until the user opens another", () => {
  const steps = [step("a", "a", { began: TEN - 24 * 60 * MINUTE }), step("b", "b")];
  const { headings, rows, fold, chosen, follows } = shown(steps);
  expect(headings).toEqual([["Claude Code", "2 prompts · $1.00"], ["Yesterday", "1 prompt  · $0.50", false], ["Today", "1 prompt  · $0.50", true]]);
  expect([rows.length, follows]).toEqual([1, ["s "]]);
  fold("Yesterday");
  const now = shown(steps, chosen.get("s"));
  expect(now.headings.slice(1).map((heading) => heading[2])).toEqual([true, false]);
  expect([now.rows.map(({ title }) => title), now.follows]).toEqual([["a"], [undefined]]);
  now.fold("Yesterday");
  expect(shown(steps, now.chosen.get("s")).headings.slice(1).map((heading) => heading[2])).toEqual([false, false]);
  // A new day is open again.
  const later = [...steps, step("c", "c", { began: TEN + 24 * 60 * MINUTE })];
  expect(shown(later, now.chosen.get("s")).rows.map(({ title }) => title)).toEqual(["c"]);
  // Nothing was asked today yet.
  expect(shown(steps.slice(0, 1)).rows.length).toBe(1);
});

test("a closed day tells that the agent is at a prompt in it", () => {
  const steps = (state: Step["state"]) => [step("a", "a", { began: TEN - 24 * 60 * MINUTE }), step("b", "b", { state })];
  const signs = (state: Step["state"], open?: string) => {
    const day = { last: new Date(TEN).toDateString(), open };
    const parts = [outline({ watched, steps: steps(state), costs: true, now: TEN }, new Map([["s", { search: "", newest: TEN, day }]]))].flat(9) as any[];
    return parts.filter((part) => part?.type === "heading" && part.expanded !== undefined).map(({ status }) => status);
  };
  expect(signs("working")).toEqual([undefined, "busy"]);
  expect(signs("needs_input")).toEqual([undefined, "warning"]);
  expect(signs("idle")).toEqual([undefined, undefined]);
  expect(signs("working", new Date(TEN).toDateString())).toEqual([undefined, undefined]);
});

test("what the days have and cost lines up, also with the total", () => {
  const day = (ago: number, costs: (number | undefined)[]) => costs.map((cost, at) => step(`${ago} ${at}`, "a", { began: TEN - ago * 24 * 60 * MINUTE + at, cost }));
  const { headings } = shown([...day(3, Array(12).fill(12.5)), ...day(2, [2.73]), ...day(1, [undefined, undefined]), ...day(0, [1234])]);
  expect(headings.map((heading) => heading[1])).toEqual([
    "16 prompts · $1,386.73",
    "12 prompts ·   $150.00",
    " 1 prompt  ·     $2.73",
    " 2 prompts ·         –",
    " 1 prompt  · $1,234.00",
  ]);
});

test("a search shows what it finds on any day", () => {
  const steps = [step("a", "Fix the login", { began: TEN - 24 * 60 * MINUTE }), step("b", "Go on")];
  const { headings, rows } = shown(steps, { search: "login" });
  expect([headings[1], rows.length]).toEqual([["Yesterday", "1 prompt  · $0.50", true], 1]);
});

test("a search says how many it found, and the total stays that of the session", () => {
  const steps = [step("a", "Fix the login"), step("b", "Go on")];
  const { rows, search, headings } = shown(steps, { search: "login" });
  expect([rows.length, search.found, headings[0]![1]]).toEqual([1, "1 of 2", "2 prompts · $1.00"]);
  expect(shown(steps, { search: "tests" }).texts).toContain("No prompt says that");
});

test("an open step shows its parts below it, and closes again", () => {
  const { rows, chosen } = shown([step("a", "Make the checkout shorter", { headings: ["What changed"], files: ["/shop/src/a.ts", "/etc/b"] })], { open: "a" });
  expect(rows.map(({ title, level }) => [title, level])).toEqual([
    ["Make the checkout shorter", undefined],
    ["What changed", 1],
    ["src/a.ts", 1],
    ["/etc/b", 1],
  ]);
  expect([rows[0]!.card, rows[0]!.text]).toEqual([true, "Make the checkout shorter"]);
  (rows[0]!.fold as () => void)();
  expect(chosen.get("s")!.open).toBeUndefined();
});

test("one step is open at a time", () => {
  const steps = [step("a", "a"), step("b", "b")];
  const { rows, chosen } = shown(steps, { open: "a" });
  (rows[1]!.fold as () => void)();
  expect(shown(steps, chosen.get("s")).rows.map(({ expanded, card }) => [expanded, card])).toEqual([
    [false, true],
    [true, true],
  ]);
});

test("choosing a step opens it, and closing a day closes the one that is open", async () => {
  const steps = [step("a", "a"), step("b", "b", { shown: false })];
  const { rows, chosen, fold } = shown(steps, { open: "a" });
  await (rows[1]!.action as () => unknown)();
  expect(chosen.get("s")!.open).toBe("b");
  fold("Today");
  expect(chosen.get("s")!.open).toBeUndefined();
});

test("tokens are told by model, what is new apart from what was read again", () => {
  const used = { model: "m", requests: 1, input: 1000, cache_read: 1_000_000, cache_write: 0, cache_write_hour: 0, output: 500 };
  expect(details({ step: step("a", "a", { tokens: [used, used] }), watched, inTerminal: true, go: async () => {} })).toMatchObject([{ title: "m · 2k new · 2.0M reread · 1k out" }]);
});

test("work without words of the user's only opens: there is nothing to go to or to copy", () => {
  const { rows, chosen } = shown([step("a", "")]);
  expect([rows[0]!.title, (rows[0]!.action as () => unknown)(), Object.keys(rows[0]!.actions!)]).toEqual(["Without words", undefined, ["Show details"]]);
  expect(chosen.get("s")!.open).toBe("a");
});

test("the command tells each step in a line", () => {
  const { message, copy } = told([step("a", "x".repeat(200)), step("b", "Fix\nit", { files: ["/a"] })]);
  expect(message).toBe("2 prompts: 2 min, $1.00");
  expect(copy.split("\n").slice(2)).toEqual([`- 10:00 ${"x".repeat(99)}… (1 min, $0.50)`, "- 10:00 Fix it (1 min, $0.50, 1 file)"]);
  expect(() => told([])).toThrow("Nothing was asked");
});
