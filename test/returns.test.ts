import { describe, expect, it } from "vite-plus/test";
import {
	computeReturn,
	isRealDate,
	navOnOrBefore,
	refuseReason,
	unitChange,
} from "../src/returns.ts";

const p = (date: string, nav: number) => ({ date, nav });

describe("computeReturn", () => {
	it("gives 25.99% a year when a NAV doubles in 1,095 days", () => {
		expect(computeReturn(p("2021-01-01", 10), p("2024-01-01", 20))).toEqual({
			startNav: 10,
			endNav: 20,
			days: 1095,
			change: 100,
			cagr: 25.99,
			usedDates: { from: "2021-01-01", to: "2024-01-01" },
		});
	});

	it("gives no yearly return under 365 days", () => {
		expect(computeReturn(p("2023-01-01", 10), p("2023-12-31", 11))).toMatchObject({
			days: 364,
			change: 10,
			cagr: null,
		});
	});

	it("starts yearly returns at exactly 365 days", () => {
		expect(computeReturn(p("2023-01-01", 10), p("2024-01-01", 11))).toMatchObject({
			days: 365,
			cagr: 10,
		});
	});

	it("handles a loss", () => {
		expect(computeReturn(p("2021-01-01", 20), p("2024-01-01", 10))).toMatchObject({
			change: -50,
			cagr: -20.63,
		});
	});
});

describe("navOnOrBefore", () => {
	const points = [p("2026-01-23", 50), p("2026-01-27", 51)];

	it("uses the last earlier NAV on a holiday", () => {
		expect(navOnOrBefore(points, "2026-01-26")).toEqual(p("2026-01-23", 50));
	});

	it("uses the day itself when there is one", () => {
		expect(navOnOrBefore(points, "2026-01-27")).toEqual(p("2026-01-27", 51));
	});

	it("finds nothing before the first NAV", () => {
		expect(navOnOrBefore(points, "2026-01-22")).toBeNull();
	});
});

describe("refuseReason", () => {
	it("refuses plans that pay out, with a reason", () => {
		expect(refuseReason("idcw")).toContain("pays money out");
	});

	it("refuses plans it cannot confirm", () => {
		expect(refuseReason("other")).toContain("cannot confirm");
		expect(refuseReason("unknown")).toContain("cannot confirm");
	});

	it("accepts growth plans", () => {
		expect(refuseReason("growth")).toBeNull();
	});
});

it("knows real dates from impossible ones", () => {
	expect(isRealDate("2024-02-29")).toBe(true);
	expect(isRealDate("2023-02-30")).toBe(false);
	expect(isRealDate("30-12-2026")).toBe(false);
	expect(isRealDate("2026-1-5")).toBe(false);
});

describe("unitChange", () => {
	it("finds a split, where the NAV jumps between two dates", () => {
		const split = [p("2026-05-29", 4570), p("2026-06-30", 459), p("2026-07-31", 461)];
		expect(unitChange(split)).toEqual([p("2026-05-29", 4570), p("2026-06-30", 459)]);
		expect(unitChange([p("2026-05-29", 100), p("2026-06-30", 1000)])).not.toBeNull();
		expect(unitChange([p("2026-05-29", 100), p("2026-06-30", 52)])).not.toBeNull();
	});

	it("accepts even a very bad or very good month", () => {
		expect(unitChange([p("2020-02-28", 100), p("2020-03-31", 62), p("2020-04-30", 95)])).toBeNull();
	});
});
