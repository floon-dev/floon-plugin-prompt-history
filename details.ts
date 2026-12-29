// What the card of an open step shows below the prompt. Each part is a function
// that gives its rows, none where it has nothing to say: to show more, add one
// to PARTS. Those with a sign and those without stand apart.

import { relative } from "node:path";
import type { Outcome, Row } from "floon";
import type { Step } from "./steps";
import type { Watched } from "./watched";
import { short } from "./words";

export interface Of {
  step: Step;
  watched: Watched;
  /** Whether the terminal still has it, and what goes to a heading there. */
  inTerminal: boolean;
  go: (heading: string) => Promise<Outcome>;
}

type Part = (of: Of) => Row[];

const PARTS: Part[] = [gone, headings, commits, files, tokens];

export const details = (of: Of): Row[] => PARTS.flatMap((part) => part(of)).map((row) => ({ level: 1, ...row }));

/** Why the terminal stayed where it was. */
function gone({ step, inTerminal }: Of): Row[] {
  return step.prompt && !inTerminal ? [{ title: "Not in the terminal", tone: "warning" }] : [];
}

/** What there is to go to in the answer. */
function headings({ step, inTerminal, go }: Of): Row[] {
  if (!step.prompt) return [];
  return step.headings.map((heading) => ({ title: heading, status: "quiet", ...(inTerminal && { action: () => go(heading) }) }));
}

function commits({ step }: Of): Row[] {
  return step.commits.map(({ id, message }) => ({
    title: message.split("\n", 1)[0]!,
    status: "good",
    actions: { "Copy commit id": () => ({ copy: id, message: "Copied" }) },
  }));
}

function files({ step, watched }: Of): Row[] {
  return step.files.map((file) => {
    // In the project, told from its folder.
    const within = relative(watched.root, file);
    const name = file.startsWith("/") && !within.startsWith("..") ? within : file;
    return { title: name, status: "plain", actions: { "Copy path": () => ({ copy: file, message: "Copied" }) } };
  });
}

/** What it read and wrote, by model: with each request it reads the whole conversation again, which is much and cheap. */
function tokens({ step }: Of): Row[] {
  const models = new Map<string, { fresh: number; reread: number; written: number }>();
  for (const { model, input, cache_read, cache_write, output } of step.tokens) {
    const sum = models.get(model) ?? { fresh: 0, reread: 0, written: 0 };
    models.set(model, { fresh: sum.fresh + input + cache_write, reread: sum.reread + cache_read, written: sum.written + output });
  }
  return [...models].map(([model, { fresh, reread, written }]) => ({
    title: [model.replace(/^claude-/, ""), `${short(fresh)} new`, reread && `${short(reread)} reread`, `${short(written)} out`].filter(Boolean).join(" · "),
    tone: "quiet",
  }));
}
