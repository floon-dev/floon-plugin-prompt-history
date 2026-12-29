import { expect, test } from "bun:test";
import { dayOf, dollars, inLine, lasting, short } from "./words";

test("times read as one says them", () => {
  expect([400, 59_400, 60_000, 3_599_000, 3_660_000, 7_200_000].map(lasting)).toEqual(["0s", "59s", "1m", "1h 00m", "1h 01m", "2h 00m"]);
});

test("costs are exact, and other amounts as much as it matters", () => {
  expect([0.001, 1.8, 1234].map(dollars)).toEqual(["< $0.01", "$1.80", "$1,234.00"]);
  expect([940, 12_400, 999_600, 1_240_000, 30_000_000].map(short)).toEqual(["940", "12k", "1.0M", "1.2M", "30M"]);
});

test("days have a name while they are close", () => {
  const now = new Date(2026, 5, 2, 12).getTime();
  const at = (...date: [number, number, number]) => dayOf(new Date(...date).getTime(), now);
  expect([at(2026, 5, 2), at(2026, 5, 1), at(2026, 4, 9), at(2025, 11, 31)]).toEqual(["Today", "Yesterday", "Sat 9 May", "Wed 31 Dec 2025"]);
});

test("a prompt goes in one line", () => {
  expect(inLine(" Fix it:\n\n- a\n- b ")).toBe("Fix it: - a - b");
  expect(inLine("\n")).toBe("Without words");
});
