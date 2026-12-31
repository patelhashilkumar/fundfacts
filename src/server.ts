import { env, waitUntil } from "cloudflare:workers";
import {
	registerAppResource,
	registerAppTool,
	RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import chartHtml from "../dist/chart/index.html?raw";
import { recordExtraRows, reserveCall } from "./limits.ts";
import type { Fund } from "./queries.ts";
import {
	firstNavDate,
	getFund,
	isQuotaError,
	lastLoad,
	latestFullDay,
	navAt,
	Reader,
	searchFunds,
	series,
} from "./queries.ts";
import type { NavPoint, ReturnResult } from "./returns.ts";
import { computeReturn, daysBetween, isRealDate, refuseReason, unitChange } from "./returns.ts";
import { buildOnce } from "./schema-cache.ts";
import {
	closedNote,
	INSTRUCTIONS,
	limitReached,
	returnText,
	searchText,
	toolError,
	toolResult,
	unknownCode,
} from "./text.ts";

const HOUR_MS = 3_600_000;
const NOTE_AFTER_DAYS = 7;
const MAX_FUNDS = 5;
const CHART_URI = "ui://fundfacts/compare.html";

// Schemas are built once, not per request: a request gets only 10 ms of CPU.
const code = z.number().int().positive().describe("Fund code from search_funds, such as 120465");
const from = z.string().describe("Start date, YYYY-MM-DD");
const to = z.string().describe("End date, YYYY-MM-DD. For 'until now', use today's date");
const common = {
	dataDate: z.string().describe("Date of the newest NAVs"),
	notice: z.string(),
};
const fundShape = {
	code: z.number(),
	name: z.string(),
	category: z.string(),
	plan: z.string().describe("direct, regular or unknown"),
	option: z.string().describe("growth, idcw (pays money out), other or unknown"),
	active: z.boolean().describe("false if there has been no NAV for more than 10 days"),
};
const returnShape = {
	startNav: z.number(),
	endNav: z.number(),
	days: z.number(),
	change: z.number().describe("Total change in percent"),
	cagr: z.number().nullable().describe("Percent a year, or null for under 365 days"),
	usedDates: z.object({ from: z.string(), to: z.string() }).describe("NAV dates really used"),
};
const notes = z.array(z.string()).describe("Tell the user about these");

const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

const schemas = {
	search: z.object({
		query: z.string().min(2).max(80).describe("Part of a fund's name, now or in the past"),
		limit: z.number().int().min(1).max(20).default(10),
	}),
	searchOut: z.object({ funds: z.array(z.object(fundShape)), more: z.boolean(), ...common }),
	nav: z.object({ code }),
	navOut: z.object({ ...fundShape, nav: z.number(), navDate: z.string(), ...common }),
	calculate: z.object({ code, from, to }),
	calculateOut: z.object({
		code: z.number(),
		name: z.string(),
		...returnShape,
		notes,
		...common,
	}),
	compare: z.object({
		codes: z.array(code).min(2).max(MAX_FUNDS).describe("2 to 5 fund codes from search_funds"),
		from,
		to,
	}),
	compareOut: z.object({
		rows: z.array(
			z.object({
				code: z.number(),
				name: z.string(),
				plan: z.string(),
				...z.object(returnShape).partial().shape,
				error: z.string().optional().describe("Why this fund has no return"),
			}),
		),
		notes,
		...common,
	}),
	status: z.object({}),
	statusOut: z.object({
		latestNavDate: z.string(),
		schemes: z.number(),
		lastLoad: z.string(),
		...common,
	}),
};

for (const schema of Object.values(schemas)) {
	buildOnce(schema);
}

type Context = { reader: Reader; dataDate: string };

/** Wraps every tool: daily cap, usage count, and errors in plain words. */
function guarded<A>(handler: (args: A, context: Context) => Promise<CallToolResult>) {
	return async (args: A): Promise<CallToolResult> => {
		const now = new Date();
		const reader = new Reader(env.DB);
		try {
			if (!(await reserveCall(env.DB, now))) {
				return toolError(limitReached(now));
			}
			const dataDate = await latestFullDay(reader);
			if (dataDate === null) {
				return toolError("FundFacts has no data yet. Please try again later.");
			}
			const result = await handler(args, { reader, dataDate });
			waitUntil(recordExtraRows(env.DB, now, reader.rowsRead));
			return result;
		} catch (error) {
			if (isQuotaError(error)) {
				return toolError(limitReached(now));
			}
			console.error("tool failed", String(error));
			return toolError("FundFacts could not read its data just now. Please try again in a minute.");
		}
	};
}

function dateProblem(start: string, end: string): string | null {
	const wrong = [start, end].find((date) => !isRealDate(date));
	if (wrong !== undefined) {
		return `${wrong.slice(0, 40)} is not a real date. Use YYYY-MM-DD, such as 2024-01-31.`;
	}
	return start < end ? null : "The start date must be before the end date.";
}

const moved = (asked: string, used: string) => daysBetween(used, asked) > NOTE_AFTER_DAYS;
const monthEnd = (asked: string, used: string) =>
	`The NAV of ${used} was used for ${asked}, because older history is month-end only.`;

function returnNotes(
	fund: Fund,
	context: Context,
	asked: { from: string; to: string },
	used: ReturnResult,
) {
	const found: Array<string> = [];
	if (moved(asked.from, used.usedDates.from)) {
		found.push(monthEnd(asked.from, used.usedDates.from));
	}
	if (!fund.active && asked.to > fund.navDate) {
		found.push(closedNote(fund.navDate));
	} else if (asked.to > context.dataDate) {
		found.push(`The latest NAV, from ${used.usedDates.to}, was used for the end date.`);
	} else if (moved(asked.to, used.usedDates.to)) {
		found.push(monthEnd(asked.to, used.usedDates.to));
	}
	return found;
}

type Outcome =
	| { error: string }
	| { result: ReturnResult; notes: Array<string>; points: Array<NavPoint> };

async function returnFor(
	fund: Fund,
	context: Context,
	asked: { from: string; to: string },
): Promise<Outcome> {
	const refused = refuseReason(fund.option);
	if (refused !== null) {
		const hint =
			fund.option === "idcw"
				? " Use search_funds to find the growth plan of the same fund, and offer that."
				: "";
		return { error: refused + hint };
	}
	const { reader } = context;
	if (!fund.active && asked.from >= fund.navDate) {
		return { error: `${closedNote(fund.navDate)} Choose a start date before that.` };
	}
	const start = await navAt(reader, fund.code, asked.from);
	if (start === null) {
		const first = await firstNavDate(reader, fund.code);
		return {
			error:
				first === null
					? "FundFacts has no price history for this fund yet."
					: `FundFacts has NAVs for this fund from ${first}. Choose a start date on or after that.`,
		};
	}
	const end = (await navAt(reader, fund.code, asked.to)) ?? start;
	if (start.date === end.date) {
		return {
			error: `Both dates use the NAV of ${start.date}, so there is no return to show. Older history is month-end only. Choose dates that are further apart.`,
		};
	}
	const points = await series(reader, fund.code, start, end);
	const changed = unitChange(points);
	if (changed !== null) {
		const [before, after] = changed;
		return {
			error: `The NAV went from ₹${before.nav} on ${before.date} to ₹${after.nav} on ${after.date}. A jump that big usually means the fund changed its unit value (a split or merge), so a return worked out from NAVs would be wrong. Choose dates that are both before or both after it.`,
		};
	}
	const result = computeReturn(start, end);
	return { result, notes: returnNotes(fund, context, asked, result), points };
}

const publicFund = ({ code: id, name, category, plan, option, active }: Fund) => ({
	code: id,
	name,
	category,
	plan,
	option,
	active,
});

const search = guarded(
	async ({ query, limit }: z.output<typeof schemas.search>, { reader, dataDate }) => {
		const found = await searchFunds(reader, query, limit + 1, dataDate);
		const funds = found.slice(0, limit);
		const more = found.length > limit;
		return toolResult(
			{ funds: funds.map(publicFund), more },
			searchText(query, funds, more),
			dataDate,
		);
	},
);

const getNav = guarded(async ({ code: id }: z.output<typeof schemas.nav>, { reader, dataDate }) => {
	const fund = await getFund(reader, id, dataDate);
	if (fund === null) {
		return toolError(unknownCode(id));
	}
	const closed = fund.active ? "" : ` ${closedNote(fund.navDate)}`;
	return toolResult(
		{ ...publicFund(fund), nav: fund.nav, navDate: fund.navDate },
		`${fund.name} (${fund.code}): NAV ₹${fund.nav} on ${fund.navDate}.${closed}`,
		dataDate,
	);
});

const calculate = guarded(
	async ({ code: id, ...asked }: z.output<typeof schemas.calculate>, context) => {
		const problem = dateProblem(asked.from, asked.to);
		if (problem !== null) {
			return toolError(problem);
		}
		const fund = await getFund(context.reader, id, context.dataDate);
		if (fund === null) {
			return toolError(unknownCode(id));
		}
		const outcome = await returnFor(fund, context, asked);
		if ("error" in outcome) {
			return toolError(`${fund.name} (${fund.code}): ${outcome.error}`);
		}
		const lines = [`${fund.name} (${fund.code}): ${returnText(outcome.result)}.`, ...outcome.notes];
		return toolResult(
			{ code: fund.code, name: fund.name, ...outcome.result, notes: outcome.notes },
			lines.join("\n"),
			context.dataDate,
		);
	},
);

const compare = guarded(async ({ codes, ...asked }: z.output<typeof schemas.compare>, context) => {
	const problem = dateProblem(asked.from, asked.to);
	if (problem !== null) {
		return toolError(problem);
	}
	const unique = [...new Set(codes)];
	if (unique.length < 2) {
		return toolError("Give the codes of at least two different funds.");
	}
	const compared = await Promise.all(
		unique.map(async (id) => {
			const fund = await getFund(context.reader, id, context.dataDate);
			if (fund === null) {
				return { row: { code: id, name: "Unknown", plan: "unknown", error: unknownCode(id) } };
			}
			const base = { code: fund.code, name: fund.name, plan: fund.plan };
			const outcome = await returnFor(fund, context, asked);
			if ("error" in outcome) {
				return { row: { ...base, error: outcome.error } };
			}
			return {
				row: { ...base, ...outcome.result },
				notes: outcome.notes.map((note) => `${fund.name}: ${note}`),
				line: {
					code: fund.code,
					name: fund.name,
					points: outcome.points,
				},
			};
		}),
	);
	const lines = compared.map(
		({ row }) =>
			`- ${row.name} (${row.code}): ${"usedDates" in row ? returnText(row) : `no result. ${row.error}`}`,
	);
	const good = compared.flatMap(({ row }) => ("usedDates" in row ? [row.usedDates] : []));
	if (good.length < 2) {
		return toolError(`Fewer than two of these funds can be compared:\n${lines.join("\n")}`);
	}
	const found = compared.flatMap((item) => item.notes ?? []);
	if (new Set(good.map((dates) => `${dates.from} ${dates.to}`)).size > 1) {
		found.unshift(
			"These funds do not cover the same period, so compare them with care: not the same period.",
		);
	}
	return toolResult(
		{ rows: compared.map(({ row }) => row), notes: found },
		["In the order you asked for, not ranked:", ...lines, ...found].join("\n"),
		context.dataDate,
		{ series: compared.flatMap((item) => (item.line ? [item.line] : [])) },
	);
});

const status = guarded(async (_args: object, { reader, dataDate }) => {
	const load = await lastLoad(reader);
	const data = {
		latestNavDate: dataDate,
		schemes: load?.schemes ?? 0,
		lastLoad: load?.finishedAt ?? "",
	};
	return toolResult(
		data,
		`${data.schemes} funds. Latest NAV date ${dataDate}. Last load ${data.lastLoad}.`,
		dataDate,
	);
});

/** A fresh server for each request, as the stateless protocol expects. */
export function createServer(): McpServer {
	const server = new McpServer(
		{ name: "fundfacts", title: "FundFacts", version: "1.0.0" },
		{
			instructions: INSTRUCTIONS,
			cacheHints: {
				"tools/list": { ttlMs: HOUR_MS, cacheScope: "public" },
				"resources/read": { ttlMs: HOUR_MS, cacheScope: "public" },
			},
		},
	);
	server.registerTool(
		"search_funds",
		{
			title: "Search funds",
			description:
				"Find Indian mutual funds by name and get their codes. Call this first whenever the user names a fund. Old names work too. Include the plan and option if the user gave them, such as 'axis large cap direct growth'.",
			inputSchema: schemas.search,
			outputSchema: schemas.searchOut,
			annotations: readOnly,
		},
		search,
	);
	server.registerTool(
		"get_nav",
		{
			title: "Get latest NAV",
			description:
				"Get the latest NAV (price per unit in rupees) of one fund and its date. Needs a code from search_funds.",
			inputSchema: schemas.nav,
			outputSchema: schemas.navOut,
			annotations: readOnly,
		},
		getNav,
	);
	server.registerTool(
		"calculate_return",
		{
			title: "Calculate a past return",
			description:
				"Calculate one fund's past return between two dates: total change, and yearly return (CAGR) for a year or more. Growth plans only. Needs a code from search_funds.",
			inputSchema: schemas.calculate,
			outputSchema: schemas.calculateOut,
			annotations: readOnly,
		},
		calculate,
	);
	registerAppTool(
		server,
		"compare_funds",
		{
			title: "Compare funds",
			description:
				"Compare the past returns of 2 to 5 funds over the same dates, with a chart where the app supports it. Growth plans only. Needs codes from search_funds. Results keep the order given; they are not a ranking.",
			inputSchema: schemas.compare,
			outputSchema: schemas.compareOut,
			annotations: readOnly,
			_meta: { ui: { resourceUri: CHART_URI } },
		},
		compare,
	);
	server.registerTool(
		"get_data_status",
		{
			title: "Check data freshness",
			description:
				"Check how fresh the data is: the latest NAV date, the number of funds and the time of the last update.",
			inputSchema: schemas.status,
			outputSchema: schemas.statusOut,
			annotations: readOnly,
		},
		status,
	);
	registerAppResource(
		server,
		"Comparison chart",
		CHART_URI,
		{ mimeType: RESOURCE_MIME_TYPE },
		() => ({
			contents: [{ uri: CHART_URI, mimeType: RESOURCE_MIME_TYPE, text: chartHtml }],
		}),
	);
	return server;
}
