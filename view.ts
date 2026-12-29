// The panel: a session's prompts by day, in the order of the terminal.
// Choosing one goes to it there and opens it here, with all there is to it.

import type { Action, Block, Row, Shown } from "floon";
import { details } from "./details";
import { goTo } from "./go";
import { type Step, says, sittingsOf, totalOf } from "./steps";
import type { Watched } from "./watched";
import { AGENTS, clock, count, dayOf, dollars, inLine, lasting } from "./words";

/** Less time is not told: some agents do not record how long an answer took. */
const NOTABLE = 500;

export interface Outline {
  watched: Watched;
  steps: Step[];
  /** Whether each prompt tells its cost. */
  costs: boolean;
  now?: number;
}

/** What the user chose for a session. */
export interface Choices {
  search: string;
  /** The step that is open, by its key: one at a time, so that the list stays one. */
  open?: string;
  /** Whether the terminal was found not to have that one. */
  gone?: boolean;
  /** The day the user opened, none where they closed it. Another last day than then is open by itself. */
  day?: { open?: string; last: string };
  /** When the newest prompt there was began: a later one opens by itself. */
  newest?: number;
}

export function outline({ watched, steps, costs, now }: Outline, chosen: Map<string, Choices>): Shown {
  const heading = { type: "heading" as const, text: AGENTS[watched.agent] };
  if (!steps.length) return [heading, "Your prompts are listed here once you send one."];
  const session = watched.session ?? "";
  const at = choicesOf(chosen, session);
  openNew(steps, at);
  const search = at.search.trim();
  const found = search ? steps.filter((step) => says(step, search)) : steps;
  const tellsCosts = costs && steps.some(({ cost }) => cost);
  const days = [...Map.groupBy(found, dateOf)];
  const lastDay = dateOf(steps.at(-1)!);
  const openDay = at.day?.last === lastDay ? at.day.open : lastDay;
  const [total, ...sums] = sumsOf([steps, ...days.map(([, steps]) => steps)]);
  return [
    { ...heading, detail: total },
    {
      type: "filters",
      search: {
        text: at.search,
        hint: "Search your prompts",
        ...(search && { found: `${found.length} of ${steps.length}` }),
        action: (text) => void (at.search = text),
      },
    },
    !found.length && { type: "text", text: "No prompt says that", tone: "quiet" },
    days.map(([day, steps], index) => {
      const last = index === days.length - 1;
      // What is looked for shows, whatever day it was.
      const open = !!search || day === openDay;
      const list = (steps: Step[]): Block => ({
        type: "list",
        rows: steps.flatMap((step) => rowsOf(step, watched, at, tellsCosts)),
        // As in a chat; for another search, from its end again.
        ...(last && { follow: `${session} ${search}` }),
      });
      return [
        headingOf(steps, dayOf(steps[0]!.began, now), sums[index]!, open, search ? undefined : () => {
          at.day = { last: lastDay, ...(!open && { open: day }) };
          // Else a prompt would be open where the user no longer is.
          at.open = undefined;
        }),
        // What was found is of any time.
        open && (search ? list(steps) : sittingsOf(steps).map((steps) => [timeOf(steps), list(steps)])),
      ];
    }),
  ];
}

const dateOf = ({ began }: Step) => new Date(began).toDateString();

/** A day, with how much there is; `fold` opens and closes it, else it stays as it is. */
function headingOf(steps: Step[], day: string, sum: string, open: boolean, fold?: Action): Block {
  const { state } = steps.at(-1)!;
  return {
    type: "heading",
    text: day,
    detail: sum,
    expanded: open,
    // Open, the prompt itself tells it.
    ...(!open && state !== "idle" && { status: TONES[state] }),
    ...(fold && { action: fold }),
  };
}

/** When the user sat down to `steps`. */
const timeOf = (steps: Step[]): Block => ({ type: "heading", text: clock(steps[0]!.began), level: 1 });

/** How many steps there are in each of `groups`, and what they cost: as wide for each, so that they line up below each other. */
function sumsOf(groups: Step[][]): string[] {
  const costs = groups.map((steps) => totalOf(steps).cost);
  const columns = [
    groups.map(({ length }) => count(length, "prompt")),
    ...(costs.some(Boolean) ? [costs.map((cost) => (cost === undefined ? "–" : dollars(cost)))] : []),
  ];
  // The word starts in one column, too: `1 prompt` ends before `12 prompts` does.
  const many = groups.some(({ length }) => length !== 1);
  columns[0] = columns[0]!.map((said, at) => (many && groups[at]!.length === 1 ? `${said} ` : said));
  const widths = columns.map((column) => Math.max(...column.map(({ length }) => length)));
  return groups.map((_, at) => columns.map((column, index) => column[at]!.padStart(widths[index]!)).join(" · "));
}

function choicesOf(chosen: Map<string, Choices>, session: string): Choices {
  const at = chosen.get(session) ?? { search: "" };
  chosen.set(session, at);
  return at;
}

/** Opens the prompt the user just sent, in place of what was open. */
function openNew(steps: Step[], at: Choices): void {
  const last = steps.findLast(({ prompt }) => prompt);
  if (!last) return;
  // In a session not seen before, one the agent is at is new.
  const isNew = at.newest === undefined ? last.state !== "idle" : last.began > at.newest;
  if (isNew) Object.assign(at, { open: last.key, gone: false, day: undefined });
  at.newest = Math.max(last.began, at.newest ?? 0);
}

/**
 * A step. Each is told in the same way, in a line, so that many can be
 * overlooked; the one chosen is open, as a card with all there is to it, and
 * the one the agent is at tells how it goes.
 */
function rowsOf(step: Step, watched: Watched, chosen: Choices, costs: boolean): Row[] {
  const { key, prompt, cost, state } = step;
  const expanded = chosen.open === key;
  const show = (open?: string) => Object.assign(chosen, { open, gone: false });
  const fold = () => void show(expanded ? undefined : key);
  const inTerminal = !!prompt && step.shown && !(expanded && chosen.gone);
  // Rather than to look for it in vain.
  const go = async (heading?: string) => {
    const outcome = await goTo(step, watched, heading);
    if (!outcome && chosen.open === key) chosen.gone = true;
    return outcome;
  };
  const choose = () => {
    show(key);
    if (inTerminal) return go();
  };
  const row: Row = {
    title: inLine(prompt),
    ...((expanded || state !== "idle") && { detail: tellOf(step), detail_tone: TONES[state] }),
    expanded,
    card: true,
    ...(expanded && prompt && { text: prompt.trim() }),
    ...((costs || expanded) && { amount: { text: cost === undefined ? "–" : dollars(cost), tone: "quiet" } as const }),
    fold,
    action: choose,
    actions: {
      ...(inTerminal && { "Go to prompt": choose }),
      [expanded ? "Hide details" : "Show details"]: fold,
      ...(prompt && { "Copy prompt": () => ({ copy: prompt, message: "Copied" }) }),
    },
  };
  return expanded ? [row, ...details({ step, watched, inTerminal, go })] : [row];
}

const TONES = { idle: "plain", working: "busy", needs_input: "warning" } as const;

/** When it was or how it stands, how long it took and what it made. */
function tellOf({ state, began, time, files, commits }: Step): string {
  const stands = { idle: clock(began), working: "working", needs_input: "needs you" }[state];
  const made = [files.length && count(files.length, "file"), commits.length && "✓"].filter(Boolean).join(" ");
  return [stands, time >= NOTABLE && lasting(time), made].filter(Boolean).join(" · ");
}
