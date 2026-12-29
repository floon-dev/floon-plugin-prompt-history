// Goes to a place in the terminal, for the user to read on from there.

import { type Outcome, FloonError, floon } from "floon";
import type { Step } from "./steps";
import type { Watched } from "./watched";

/** Goes to the prompt of `step`, or to `heading` in the answer to it; nothing where the terminal does not have it. */
export async function goTo({ prompt, later }: Step, { pane }: Watched, heading?: string): Promise<Outcome> {
  const show = (heading?: string) => floon.call("agent.show_prompt", { pane, prompt: { said: { text: prompt, later, heading } } });
  try {
    // An agent may show a heading otherwise than it wrote it: then the answer from its beginning.
    await show(heading).catch((error) => (heading && isGone(error) ? show() : Promise.reject(error)));
  } catch (error) {
    if (isGone(error)) return;
    throw error;
  }
  return { show: { pane } };
}

const isGone = (error: unknown) => error instanceof FloonError && error.kind === "not_found";
