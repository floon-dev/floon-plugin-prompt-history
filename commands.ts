// What the commands answer: for the user to paste elsewhere, and for an agent
// that asks in a terminal.

import { type Step, totalOf } from "./steps";
import { clock, count, dollars, inLine, lasting } from "./words";

/** The longest prompt told whole. */
const LINE = 100;

/** Each step in a line, the first one first. */
export function told(steps: Step[]): { message: string; copy: string } {
  if (!steps.length) throw new Error("Nothing was asked in this session yet");
  const { time, cost } = totalOf(steps);
  const took = (time: number, cost?: number) => [lasting(time), cost && dollars(cost)].filter(Boolean).join(", ");
  const lines = steps.map(({ prompt, began, time, cost, files, commits }) => {
    const whole = inLine(prompt);
    const said = whole.length > LINE ? `${whole.slice(0, LINE - 1)}…` : whole;
    const more = [files.length && count(files.length, "file"), commits.length && count(commits.length, "commit")];
    return `- ${clock(began)} ${said} (${[took(time, cost), ...more].filter(Boolean).join(", ")})`;
  });
  const message = `${count(steps.length, "prompt")}: ${took(time, cost)}`;
  return { message, copy: [message, "", ...lines].join("\n") };
}
