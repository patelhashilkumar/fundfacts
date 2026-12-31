import { beforeAll, describe, expect, it } from "vite-plus/test";
import { call, LATEST, seed } from "./seed.ts";

beforeAll(seed);

const GROWTH = 120465;
const range = (from: string, to: string, code = GROWTH) => ({ code, from, to });

describe("calculate_return", () => {
	it("calculates change and yearly return over five years", async () => {
		const { data, text } = await call("calculate_return", range("2021-12-31", LATEST));
		expect(data).toMatchObject({
			startNav: 50,
			endNav: 75,
			days: 1825,
			change: 50,
			cagr: 8.45,
			usedDates: { from: "2021-12-31", to: LATEST },
			dataDate: LATEST,
		});
		expect(text).toContain("8.45% a year");
	});

	it("gives no yearly return for a short period", async () => {
		const { data, text } = await call("calculate_return", range("2026-11-30", LATEST));
		expect(data.cagr).toBeNull();
		expect(text).toContain("under one year");
	});

	it("refuses an IDCW plan and points to the growth plan", async () => {
		const { text, isError } = await call("calculate_return", range("2021-12-31", LATEST, 120466));
		expect(isError).toBe(true);
		expect(text).toContain("pays money out");
		expect(text).toContain("growth plan");
	});

	it("refuses a plan it cannot confirm", async () => {
		const { text, isError } = await call("calculate_return", range("2021-12-31", LATEST, 200005));
		expect(isError).toBe(true);
		expect(text).toContain("cannot confirm");
	});

	it("does not show a false 0% when both dates use the same NAV", async () => {
		const { text, isError } = await call("calculate_return", range("2024-03-15", "2024-03-27"));
		expect(isError).toBe(true);
		expect(text).toContain("Both dates use the NAV of 2024-02-29");
	});

	it("explains a start date before our data", async () => {
		const { text, isError } = await call("calculate_return", range("2020-01-01", LATEST, 200001));
		expect(isError).toBe(true);
		expect(text).toContain("FundFacts has NAVs for this fund from 2025-06-30");
	});

	it("notes when month-end history moved a date by more than a week", async () => {
		const { data } = await call("calculate_return", range("2024-03-20", LATEST));
		expect(data.usedDates.from).toBe("2024-02-29");
		expect(data.notes.join(" ")).toContain("month-end");
	});

	it("says when a fund's NAVs ended before the end date", async () => {
		const { data } = await call("calculate_return", range("2021-12-31", LATEST, 200002));
		expect(data.usedDates.to).toBe("2024-03-28");
		expect(data.notes.join(" ")).toContain("last NAV is from 2024-03-28");
	});

	it("uses the latest NAV for a future end date and says so", async () => {
		const { data } = await call("calculate_return", range("2021-12-31", "2027-06-30"));
		expect(data.usedDates.to).toBe(LATEST);
		expect(data.notes.join(" ")).toContain("latest NAV");
	});

	it("refuses a period in which the unit value changed", async () => {
		const { text, isError } = await call("calculate_return", range("2025-12-31", LATEST, 200006));
		expect(isError).toBe(true);
		expect(text).toContain("₹4570 on 2026-05-29 to ₹459 on 2026-06-30");
		const after = await call("calculate_return", range("2026-06-30", LATEST, 200006));
		expect(after.data.change).toBe(2.4);
	});

	it("says a fund had closed before the start date", async () => {
		const { text, isError } = await call("calculate_return", range("2025-01-31", LATEST, 200002));
		expect(isError).toBe(true);
		expect(text).toContain("last NAV is from 2024-03-28");
	});

	it("explains bad dates in plain words", async () => {
		const swapped = await call("calculate_return", range(LATEST, "2021-12-31"));
		expect(swapped.text).toContain("must be before");
		const impossible = await call("calculate_return", range("2023-02-30", LATEST));
		expect(impossible.isError).toBe(true);
		expect(impossible.text).toContain("2023-02-30 is not a real date");
	});
});

describe("compare_funds", () => {
	const dates = { from: "2021-12-31", to: LATEST };

	it("keeps the order given and never ranks", async () => {
		const { data, meta } = await call("compare_funds", { codes: [112277, 120465], ...dates });
		expect(data.rows).toMatchObject([
			{ code: 112277, change: 39.13 },
			{ code: 120465, change: 50 },
		]);
		expect(meta).toMatchObject({
			series: [
				{ code: 112277, points: [{ date: "2021-12-31", nav: 46 }, {}, { date: LATEST }] },
				{ code: 120465 },
			],
		});
	});

	it("draws one point a month between the two dates", async () => {
		const { meta } = await call("compare_funds", { codes: [120465, 112277], ...dates });
		const [first] = meta?.series as Array<{ points: Array<{ date: string }> }>;
		expect(first?.points.map((point) => point.date)).toEqual([
			"2021-12-31",
			"2024-01-31",
			"2024-02-29",
			"2024-03-28",
			"2026-11-30",
			LATEST,
		]);
	});

	it("counts a repeated code once", async () => {
		const { isError, text } = await call("compare_funds", { codes: [120465, 120465], ...dates });
		expect(isError).toBe(true);
		expect(text).toContain("two different funds");
	});

	it("shows an error on one row and results on the others", async () => {
		const { data, isError } = await call("compare_funds", {
			codes: [120465, 120466, 112277],
			...dates,
		});
		expect(isError).toBe(false);
		expect(data.rows[1].error).toContain("pays money out");
		expect(data.rows[2].change).toBe(39.13);
	});

	it("fails when fewer than two funds can be compared", async () => {
		const { isError, text } = await call("compare_funds", { codes: [120465, 120466], ...dates });
		expect(isError).toBe(true);
		expect(text).toContain("120466");
	});

	it("notes when the periods differ", async () => {
		const { data } = await call("compare_funds", { codes: [120465, 200002], ...dates });
		expect(data.notes.join(" ")).toContain("not the same period");
	});

	it("needs 2 to 5 codes", async () => {
		expect((await call("compare_funds", { codes: [120465], ...dates })).isError).toBe(true);
		const six = [1, 2, 3, 4, 5, 6];
		expect((await call("compare_funds", { codes: six, ...dates })).isError).toBe(true);
	});
});
