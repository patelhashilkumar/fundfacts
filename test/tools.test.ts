import { beforeAll, describe, expect, it } from "vite-plus/test";
import { parseQuery } from "../src/queries.ts";
import { call, LATEST, seed } from "./seed.ts";

beforeAll(seed);

const codes = (data: { funds: Array<{ code: number }> }) => data.funds.map((fund) => fund.code);

describe("parseQuery", () => {
	it("turns words into quoted prefixes, and short ones into exact words", () => {
		expect(parseQuery('axis "blue* OR (')?.match).toBe('"axis"* AND "blue"* AND "or"');
	});

	it("drops filler words", () => {
		expect(parseQuery("SBI Contra Mutual Fund")?.match).toBe('"sbi"* AND "contra"*');
		expect(parseQuery("fund plan scheme")).toBeNull();
	});

	it("reads plan and option words as filters, not as part of the name", () => {
		expect(parseQuery("hdfc direct growth")).toEqual({
			match: '"hdfc"*',
			plan: "direct",
			option: "growth",
		});
		expect(parseQuery("hdfc regular dividend")).toMatchObject({ plan: "regular", option: "idcw" });
		expect(parseQuery("hdfc dividend yield")?.option).toBeNull();
		expect(parseQuery("direct growth")).toBeNull();
	});

	it("treats midcap and mid cap as the same words", () => {
		const either = '("midcap"* OR "mid cap"*)';
		expect(parseQuery("hdfc midcap")?.match).toBe(`"hdfc"* AND ${either}`);
		expect(parseQuery("hdfc mid cap")?.match).toBe(`"hdfc"* AND ${either}`);
	});
});

describe("search_funds", () => {
	it("lists every match and says to ask the user", async () => {
		const { data, text } = await call("search_funds", { query: "axis large cap" });
		expect(new Set(codes(data))).toEqual(new Set([120465, 112277, 120466]));
		expect(text).toContain("3 funds match 'axis large cap'. If the user already said");
		expect(text).toContain("120465");
		expect(data.funds[0]).toMatchObject({ active: true });
		expect(data).toMatchObject({ dataDate: LATEST });
		expect(data.notice).toContain("Past returns do not predict future returns");
	});

	it("finds a fund by its old name", async () => {
		const { data } = await call("search_funds", { query: "axis bluechip direct" });
		expect(codes(data)).toEqual([120465]);
	});

	it("survives punctuation and search operators", async () => {
		for (const query of ['axis "blue* OR (', "NEAR(a b)", "'; DROP TABLE funds;--", "* *"]) {
			expect((await call("search_funds", { query })).isError).toBe(false);
		}
	});

	it("finds plans whose names do not say regular or growth", async () => {
		const { data } = await call("search_funds", { query: "quiet mid cap regular growth" });
		expect(codes(data)).toEqual([200007]);
	});

	it("finds a fund whether or not mid cap is written as one word", async () => {
		expect(codes((await call("search_funds", { query: "quiet midcap" })).data)).toHaveLength(2);
		expect(codes((await call("search_funds", { query: "joined mid cap" })).data)).toEqual([200009]);
	});

	it("gives a hint when nothing matches", async () => {
		const { data, text, isError } = await call("search_funds", { query: "zzzz" });
		expect(isError).toBe(false);
		expect(data.funds).toEqual([]);
		expect(text).toContain("fund house");
	});

	it("says when there are more matches than it shows", async () => {
		const { data, text } = await call("search_funds", { query: "axis", limit: 2 });
		expect(data.funds).toHaveLength(2);
		expect(text).toContain("More than 2 funds match");
	});

	it("refuses bad input", async () => {
		expect((await call("search_funds", { query: "a" })).isError).toBe(true);
		expect((await call("search_funds", { query: "a".repeat(81) })).isError).toBe(true);
		expect((await call("search_funds", { query: "axis", limit: 21 })).isError).toBe(true);
	});

	it("marks a fund inactive after 10 days without a NAV", async () => {
		const { data } = await call("search_funds", { query: "edge" });
		expect(data.funds).toMatchObject([
			{ code: 200003, active: true },
			{ code: 200004, active: false },
		]);
	});
});

describe("get_nav", () => {
	it("gives the latest NAV with its date", async () => {
		const { data, text } = await call("get_nav", { code: 120465 });
		expect(data).toMatchObject({ code: 120465, nav: 75, navDate: LATEST, dataDate: LATEST });
		expect(text).toContain("₹75");
	});

	it("explains a wrong code", async () => {
		const { text, isError } = await call("get_nav", { code: 999999 });
		expect(isError).toBe(true);
		expect(text).toBe("No fund has code 999999. Use search_funds to find the right code.");
	});

	it("says when a fund looks closed", async () => {
		expect((await call("get_nav", { code: 200002 })).text).toContain("may have merged or closed");
	});
});

it("get_data_status reports how fresh the data is", async () => {
	expect((await call("get_data_status")).data).toMatchObject({
		latestNavDate: LATEST,
		schemes: 8784,
		lastLoad: "2026-12-31T02:13:41Z",
	});
});
