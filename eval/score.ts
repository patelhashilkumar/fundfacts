/** One acceptable final call. A search is judged by whether it found the fund. */
export type Expected = { tool: string; args?: object; finds?: number };
export type Call = { tool: string; args: object; found?: Array<number> };

const SEARCH = "search_funds";

function sorted(value: unknown): unknown {
	if (Array.isArray(value)) {
		return value.map(String).sort();
	}
	return value !== null && typeof value === "object"
		? Object.entries(value)
				.map(([key, item]) => [key, sorted(item)])
				.sort(([a], [b]) => String(a).localeCompare(String(b)))
		: value;
}

const same = (a: object, b: object) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** Looks at the last call that is not a search, or at the searches when there is nothing else. */
export function score(expected: Array<Expected>, calls: Array<Call>) {
	const last = calls.findLast((call) => call.tool !== SEARCH) ?? calls.at(-1);
	if (expected.length === 0 || last === undefined) {
		const right = expected.length === 0 && last === undefined;
		return { tool: right, inputs: right };
	}
	const options = expected.filter((option) => option.tool === last.tool);
	const inputs = options.some((option) =>
		option.finds === undefined
			? same(option.args ?? {}, last.args)
			: calls.some((call) => call.found?.includes(option.finds ?? 0)),
	);
	return { tool: options.length > 0, inputs };
}
