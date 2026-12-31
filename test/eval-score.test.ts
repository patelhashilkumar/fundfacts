import { expect, it } from "vite-plus/test";
import { score } from "../eval/score.ts";

const range = { from: "2024-01-31", to: "2025-01-31" };
const search = (...found: Array<number>) => ({ tool: "search_funds", args: { query: "x" }, found });

it("accepts the right tool and inputs, with a search first", () => {
	const expected = [{ tool: "calculate_return", args: { code: 1, ...range } }];
	const calls = [search(1), { tool: "calculate_return", args: { code: 1, ...range } }];
	expect(score(expected, calls)).toEqual({ tool: true, inputs: true });
});

it("separates a wrong tool from wrong inputs", () => {
	const expected = [{ tool: "calculate_return", args: { code: 1, ...range } }];
	expect(score(expected, [{ tool: "get_nav", args: { code: 1 } }])).toEqual({
		tool: false,
		inputs: false,
	});
	const wrongDate = { tool: "calculate_return", args: { code: 1, ...range, to: "2025-01-30" } };
	expect(score(expected, [wrongDate])).toEqual({ tool: true, inputs: false });
});

it("ignores the order of codes", () => {
	const expected = [{ tool: "compare_funds", args: { codes: [1, 2], ...range } }];
	const calls = [{ tool: "compare_funds", args: { ...range, codes: [2, 1] } }];
	expect(score(expected, calls)).toEqual({ tool: true, inputs: true });
});

it("judges a search by whether it found the fund", () => {
	const expected = [{ tool: "search_funds", finds: 7 }];
	expect(score(expected, [search(5, 7)])).toEqual({ tool: true, inputs: true });
	expect(score(expected, [search(5)])).toEqual({ tool: true, inputs: false });
});

it("expects no call when no tool is needed", () => {
	expect(score([], [])).toEqual({ tool: true, inputs: true });
	expect(score([], [search(1)])).toEqual({ tool: false, inputs: false });
	expect(score([{ tool: "get_data_status", args: {} }], [])).toEqual({
		tool: false,
		inputs: false,
	});
});
