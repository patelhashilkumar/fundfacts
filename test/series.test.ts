import { expect, test } from "vitest";
import funds from "../public/funds.json";
import { change, indexed, marks, monthAt, yearly } from "../public/series.js";

test("every fund on the page has 60 month-end prices", () => {
	expect(funds.length).toBeGreaterThan(5);
	for (const fund of funds) {
		expect(fund.nav.length, fund.name).toBe(60);
	}
});

test("changes are worked out from the first price to the last", () => {
	expect(change([50, 60, 75])).toBeCloseTo(0.5);
	expect(indexed([50, 75])).toEqual([100, 150]);
	expect(yearly([100, ...Array.from({ length: 11 }, () => 105), 110])).toBeCloseTo(0.1);
	expect((1 + yearly(Array.from({ length: 25 }, (_, i) => 100 + i))) ** 2).toBeCloseTo(1.24);
});

test("the months count back from the last day", () => {
	expect(monthAt("2026-12-30", 60, 59)).toBe("December 2026");
	expect(monthAt("2026-12-30", 60, 0)).toBe("January 2022");
	expect(monthAt("2026-03-31", 4, 0)).toBe("December 2025");
});

test("axis marks are round and inside the range", () => {
	expect(marks(82, 224)).toEqual([100, 150, 200]);
	for (const [low, high] of [
		[43.6, 76.4],
		[1000, 2500],
	] as const) {
		const list = marks(low, high);
		expect(list.length).toBeGreaterThanOrEqual(2);
		expect(list.length).toBeLessThanOrEqual(5);
		expect(list.every((mark) => mark >= low && mark <= high)).toBe(true);
	}
});
