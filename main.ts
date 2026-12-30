// Prompt History: the prompts of the session you look at, and what came of each.
// The parts:
//
//   watched.ts          which agent the user looks at
//   works.ts            what floon tells of a session, read again as it goes on
//   steps.ts            a session as steps: a prompt, and all that came of it
//   prices.ts           what tokens cost
//   view.ts             the panel
//   details.ts          what an open step shows: one function for each part
//   go.ts               to a prompt or a heading in the terminal
//   commands.ts         what the commands answer
//   words.ts            times and money as one reads them

import { floon } from "floon";
import { told } from "./commands";
import { Prices } from "./prices";
import { stepsOf } from "./steps";
import { type Choices, promptList } from "./view";
import { type Watched, Watcher } from "./watched";
import { SOON, Works } from "./works";

const VIEW = "prompts";
/** How often it looks whether there is news, while somebody sees it. */
const OFTEN = 1000;
const HOUR = 60 * 60 * 1000;

const watcher = new Watcher();
const works = new Works();
const prices = new Prices(floon.data);
const loaded = prices.load();

const stepsIn = async (watched: Watched) =>
  stepsOf(await works.of(watched), { agent: watched.agent, state: watched.state, priceOf: (agent, tokens) => prices.of(agent, tokens) });

floon.view(VIEW, async ({ project, keep }) => {
  await loaded;
  const watched = await watcher.in(project);
  if (!watched) return "No agent runs in this project. Start one, and your prompts to it are listed here.";
  const { costs } = await floon.settings<{ costs: boolean }>();
  const chosen = keep(() => new Map<string, Choices>());
  return promptList({ watched, steps: await stepsIn(watched), costs }, chosen);
});

floon.command("list", async ({ pane, project }) => {
  await loaded;
  const watched = pane ? await watcher.at(pane) : project && (await watcher.in(project));
  if (!watched) throw new Error("No agent runs here. Try it in a project where one does");
  return told(await stepsIn(watched));
});

async function renewPrices(): Promise<void> {
  try {
    if (await prices.renew()) floon.refresh(VIEW);
  } catch (error) {
    console.error("No new prices:", error);
  }
}

for (const event of ["workspace.focus", "workspace.activity", "agent.sessions", "plugin.settings"] as const) {
  floon.on(event, () => floon.refresh(VIEW));
}
floon.on("workspace.activity", () => setTimeout(() => floon.refresh(VIEW), SOON));
// How long an agent works counts up, and so does what it takes.
setInterval(() => {
  if (floon.openFor(VIEW).length) floon.refresh(VIEW);
}, OFTEN);

await loaded;
void renewPrices();
setInterval(() => void renewPrices(), HOUR);
