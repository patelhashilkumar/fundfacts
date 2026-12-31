import { describe, expect, it } from "vite-plus/test";
import { buildChart, valueAt } from "../src/chart/model.ts";

const SIZE = { width: 600, height: 300 };
const fund = (code: number, points: Array<[string, number]>) => ({
	code,
	name: `Fund ${code}`,
	points: points.map(([date, nav]) => ({ date, nav })),
});

describe("buildChart", () => {
	it("starts every fund at 100 so different NAVs can be compared", () => {
		const { lines } = buildChart(
			[
				fund(1, [
					["2024-01-31", 50],
					["2024-12-31", 75],
				]),
				fund(2, [
					["2024-01-31", 1000],
					["2024-12-31", 900],
				]),
			],
			SIZE,
		);
		expect(lines.map((line) => line.values.map((point) => point.value))).toEqual([
			[100, 150],
			[100, 90],
		]);
		expect(lines[0]?.values[0]?.y).toBe(lines[1]?.values[0]?.y);
	});

	it("starts a later fund at its own first date", () => {
		const { lines } = buildChart(
			[
				fund(1, [
					["2022-01-31", 10],
					["2024-01-31", 20],
				]),
				fund(2, [
					["2023-01-31", 10],
					["2024-01-31", 11],
				]),
			],
			SIZE,
		);
		expect(lines[1]?.values[0]?.x).toBeGreaterThan(lines[0]?.values[0]?.x ?? 0);
		expect(lines[1]?.values[0]?.value).toBe(100);
	});

	it("never produces broken numbers for a flat line or a single point", () => {
		const flat = buildChart(
			[
				fund(1, [
					["2024-01-31", 10],
					["2024-12-31", 10],
				]),
				fund(2, [["2024-01-31", 10]]),
			],
			SIZE,
		);
		expect(JSON.stringify(flat)).not.toMatch(/NaN|null|Infinity/);
		expect(flat.lines[1]?.path).toBe("");
		expect(flat.lines[1]?.values).toHaveLength(1);
		const alone = buildChart([fund(3, [["2024-01-31", 10]])], SIZE);
		expect(JSON.stringify(alone)).not.toMatch(/NaN|null|Infinity/);
	});

	it("keeps five funds in the order given", () => {
		const five = [5, 3, 1, 4, 2].map((code) =>
			fund(code, [
				["2024-01-31", 10],
				["2024-12-31", 10 + code],
			]),
		);
		expect(buildChart(five, SIZE).lines.map((line) => line.code)).toEqual([5, 3, 1, 4, 2]);
	});

	it("keeps every point and tick inside the drawing", () => {
		const { lines, xTicks, yTicks } = buildChart(
			[
				fund(1, [
					["2021-12-31", 10],
					["2022-06-30", 4],
					["2026-12-30", 33],
				]),
			],
			{ width: 320, height: 220 },
		);
		for (const { x, y } of lines[0]?.values ?? []) {
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThanOrEqual(320);
			expect(y).toBeGreaterThanOrEqual(0);
			expect(y).toBeLessThanOrEqual(220);
		}
		expect(xTicks.length).toBeGreaterThanOrEqual(2);
		expect(yTicks.length).toBeGreaterThanOrEqual(3);
		expect(yTicks.map((tick) => tick.label)).toContain("100");
	});
});

it("valueAt gives the last value on or before a date", () => {
	const [line] = buildChart(
		[
			fund(1, [
				["2024-01-31", 10],
				["2024-03-28", 12],
			]),
		],
		SIZE,
	).lines;
	expect(line && valueAt(line, "2024-03-01")?.value).toBe(100);
	expect(line && valueAt(line, "2024-01-01")).toBeNull();
});

it("never repeats a label, even over a few days", () => {
	const { xTicks, yTicks } = buildChart(
		[
			fund(1, [
				["2026-12-28", 74.94],
				["2026-12-29", 74.86],
				["2026-12-30", 74.48],
			]),
		],
		SIZE,
	);
	const labels = [xTicks, yTicks].map((ticks) => ticks.map((tick) => tick.label));
	for (const list of labels) {
		expect(new Set(list).size).toBe(list.length);
	}
	expect(labels[0]).toContain("28 Dec");
});
