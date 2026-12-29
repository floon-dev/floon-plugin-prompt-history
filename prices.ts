// What tokens cost, by the list of models.dev: dollars for a million of each
// kind. The agents' own accounts may cost less: a subscription has a fixed
// price.

import { join } from "node:path";
import type { AgentKind, WorkTokens } from "floon";

const LIST = "https://models.dev/api.json";
const DAY = 24 * 60 * 60 * 1000;

interface Cost {
  input: number;
  output: number;
  cache_read?: number;
  cache_write?: number;
}
/** More for requests that send more than `over` tokens. */
interface Price extends Cost {
  tiers?: (Cost & { over: number })[];
}
type Table = Record<string, Record<string, Price>>;

const PROVIDERS: Record<AgentKind, string> = {
  claude_code: "anthropic",
  codex: "openai",
  antigravity: "google",
  open_code: "opencode",
};

export class Prices {
  private table: Table = {};
  private read = 0;
  private tried = 0;

  constructor(private folder: string) {}

  private get file() {
    return Bun.file(join(this.folder, "prices.json"));
  }

  async load(): Promise<void> {
    try {
      ({ table: this.table, read: this.read } = await this.file.json());
    } catch {
      // Not read yet.
    }
  }

  /** Reads the list again if it is old. Gives whether it did. */
  async renew(): Promise<boolean> {
    const now = Date.now();
    if (now - this.read < 7 * DAY || now - this.tried < DAY / 24) return false;
    this.tried = now;
    const answer = await fetch(LIST);
    if (!answer.ok) throw new Error(`models.dev says ${answer.status}`);
    this.table = tableOf((await answer.json()) as never);
    this.read = now;
    await Bun.write(this.file, JSON.stringify({ read: now, table: this.table }));
    return true;
  }

  of(agent: AgentKind, tokens: WorkTokens): number | undefined {
    const models = this.table[tokens.provider ?? PROVIDERS[agent]] ?? {};
    // Antigravity names how hard the model thinks, too.
    const price = models[tokens.model] ?? models[tokens.model.replace(/-(?:minimal|low|medium|high)$/, "")];
    return price && costOf(price, tokens);
  }
}

/** The list's prices, without all else it says. */
export function tableOf(list: Record<string, { models: Record<string, { cost?: any }> }>): Table {
  const table: Table = {};
  const plain = ({ input, output, cache_read, cache_write }: Cost): Cost => ({ input, output, cache_read, cache_write });
  for (const [provider, { models }] of Object.entries(list)) {
    table[provider] = {};
    for (const [model, { cost }] of Object.entries(models)) {
      if (!cost) continue;
      const tiers = (cost.tiers ?? [])
        .filter(({ tier }: any) => tier?.type === "context")
        .map((more: any) => ({ ...plain(more), over: more.tier.size }));
      table[provider][model] = { ...plain(cost), ...(tiers.length && { tiers }) };
    }
  }
  return table;
}

export function costOf(price: Price, tokens: WorkTokens): number {
  const { input, cache_read, cache_write, cache_write_hour, output, requests } = tokens;
  const sent = (input + cache_read + cache_write) / Math.max(requests, 1);
  const tier = price.tiers?.filter(({ over }) => sent > over).sort((a, b) => b.over - a.over)[0];
  const cost = tier ?? price;
  const dollars =
    input * cost.input +
    cache_read * (cost.cache_read ?? cost.input) +
    (cache_write - cache_write_hour) * (cost.cache_write ?? cost.input) +
    // Kept for an hour, it costs twice what was sent does.
    cache_write_hour * 2 * cost.input +
    output * cost.output;
  return dollars / 1e6;
}
