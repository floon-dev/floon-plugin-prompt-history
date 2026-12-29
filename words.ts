// Times, amounts and prompts as one reads them.

import type { AgentKind } from "floon";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 24 * 60 * 60 * 1000;

export const AGENTS: Record<AgentKind, string> = {
  claude_code: "Claude Code",
  codex: "Codex",
  open_code: "OpenCode",
  antigravity: "Antigravity",
};

/** `40 s`, `12 min`, `6 h 40`. */
export function lasting(time: number): string {
  const seconds = Math.round(time / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
}

/** `$4.20`, `$1,234.50`. */
export function dollars(amount: number): string {
  if (amount > 0 && amount < 0.01) return "< $0.01";
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** `14:02`. */
export function clock(at: number): string {
  const time = new Date(at);
  return [time.getHours(), time.getMinutes()].map((part) => String(part).padStart(2, "0")).join(":");
}

/** `Today`, `Yesterday`, `Dec 14`, with the year where it is not this one. */
export function dayOf(at: number, now = Date.now()): string {
  const day = new Date(at);
  if (day.toDateString() === new Date(now).toDateString()) return "Today";
  if (day.toDateString() === new Date(now - DAY).toDateString()) return "Yesterday";
  const year = day.getFullYear() === new Date(now).getFullYear() ? "" : ` ${day.getFullYear()}`;
  return `${MONTHS[day.getMonth()]} ${day.getDate()}${year}`;
}

export function count(number: number, one: string, many = `${one}s`): string {
  return `${number.toLocaleString("en-US")} ${number === 1 ? one : many}`;
}

/** `940`, `12k`, `1.2M`. */
export function short(number: number): string {
  if (number < 1000) return String(number);
  if (number < 999_500) return `${Math.round(number / 1000)}k`;
  return `${(number / 1e6).toFixed(number < 1e7 ? 1 : 0)}M`;
}

/** What stands for a picture in a prompt. */
const PICTURE = /\[Image #\d+\]/g;

/** A prompt in one line, without its pictures: those are not there to be seen. */
export function inLine(prompt: string): string {
  const line = (text: string) => text.replace(/\s+/g, " ").trim();
  return line(prompt.replace(PICTURE, "")) || (prompt.match(PICTURE) ? "A picture" : "Without words");
}
