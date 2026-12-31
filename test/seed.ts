import { env } from "cloudflare:workers";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { exports } from "cloudflare:workers";

export const MCP_URL = "https://fundfacts.your-people.workers.dev/mcp";
export const LATEST = "2026-12-30";

type Seed = {
	code: number;
	name: string;
	option?: string;
	plan?: string;
	aliases?: string;
	navDate?: string;
	nav?: number;
	history?: Record<string, number>;
};

const FIVE_YEARS = {
	"2021-12-31": 50,
	"2024-01-31": 60,
	"2024-02-29": 62,
	"2024-03-28": 63,
	"2026-11-30": 74,
	"2026-12-29": 75.5,
	[LATEST]: 75,
};

export const FUNDS: Array<Seed> = [
	{
		code: 120465,
		name: "Axis Large Cap Fund - Direct Plan - Growth",
		aliases: "Axis Bluechip Fund",
		nav: 75,
		history: FIVE_YEARS,
	},
	{
		code: 112277,
		name: "Axis Large Cap Fund - Regular Plan - Growth",
		plan: "regular",
		aliases: "Axis Bluechip Fund",
		nav: 64,
		history: { "2021-12-31": 46, "2024-02-29": 55, [LATEST]: 64 },
	},
	{ code: 120466, name: "Axis Large Cap Fund - Direct Plan - IDCW", option: "idcw", nav: 27 },
	{
		code: 200001,
		name: "Newer Growth Fund - Direct - Growth",
		nav: 12,
		history: { "2025-06-30": 10, [LATEST]: 12 },
	},
	{
		code: 200002,
		name: "Closed Growth Fund - Direct - Growth",
		navDate: "2024-03-28",
		nav: 30,
		history: { "2021-12-31": 20, "2024-03-28": 30 },
	},
	{ code: 200003, name: "Edge Ten Days - Direct - Growth", navDate: "2026-12-20" },
	{ code: 200004, name: "Edge Eleven Days - Direct - Growth", navDate: "2026-12-19" },
	{
		code: 200006,
		name: "Split Liquid Fund - Direct - Growth",
		nav: 470,
		history: { "2025-12-31": 4400, "2026-05-29": 4570, "2026-06-30": 459, [LATEST]: 470 },
	},
	// A regular growth plan whose name does not say so, as with about one in five real ones.
	{ code: 200007, name: "Quiet Mid Cap Fund", plan: "regular" },
	{ code: 200008, name: "Quiet Mid Cap Fund - Direct", plan: "direct" },
	{ code: 200009, name: "Joined Midcap Index Fund - Direct - Growth" },
	{ code: 200005, name: "Example Gold ETF", plan: "unknown", option: "unknown" },
];

export async function seed(): Promise<void> {
	const { DB } = env;
	const statements = ["funds", "nav_history", "load_runs", "usage"].map((table) =>
		DB.prepare(`DELETE FROM ${table}`),
	);
	statements.push(
		DB.prepare(
			`INSERT INTO load_runs (kind, nav_date, rows_seen, rows_written, status, funds_total, funds_active, finished_at)
			 VALUES ('daily', ?, 8333, 0, 'ok', 8784, 8700, '2026-12-31T02:13:41Z')`,
		).bind(LATEST),
		DB.prepare(
			`INSERT INTO load_runs (kind, nav_date, rows_seen, rows_written, status, funds_total, funds_active, finished_at)
			 VALUES ('daily', '2026-12-31', 600, 0, 'held', 1, 1, '2026-12-31T23:00:00Z')`,
		),
	);
	for (const fund of FUNDS) {
		statements.push(
			DB.prepare(
				`INSERT INTO funds (code, name, aliases, fund_house, category, plan, option, nav, nav_date)
				 VALUES (?, ?, ?, 'Axis Mutual Fund', 'Equity Scheme: Large Cap Fund', ?, ?, ?, ?)`,
			).bind(
				fund.code,
				fund.name,
				fund.aliases ?? "",
				fund.plan ?? "direct",
				fund.option ?? "growth",
				fund.nav ?? 10,
				fund.navDate ?? LATEST,
			),
		);
		for (const [date, nav] of Object.entries(fund.history ?? {})) {
			statements.push(
				DB.prepare("INSERT INTO nav_history (code, nav_date, nav) VALUES (?, ?, ?)").bind(
					fund.code,
					date,
					nav,
				),
			);
		}
	}
	await DB.batch(statements);
}

/** The real MCP client, talking to the real Worker in-process. */
export async function connect(): Promise<Client> {
	const visitor = `198.51.100.${Math.floor(Math.random() * 250)}`;
	const client = new Client(
		{ name: "test", version: "1.0.0" },
		{ versionNegotiation: { mode: "auto" } },
	);
	await client.connect(
		new StreamableHTTPClientTransport(new URL(MCP_URL), {
			fetch: (url, init) => {
				const request = new Request(url, init);
				request.headers.set("cf-connecting-ip", visitor);
				request.headers.set("host", new URL(MCP_URL).host);
				return exports.default.fetch(request);
			},
		}),
	);
	return client;
}

export async function call(name: string, args: Record<string, unknown> = {}) {
	const client = await connect();
	const result = await client.callTool({ name, arguments: args });
	await client.close();
	const text = result.content.map((part) => (part.type === "text" ? part.text : "")).join("\n");
	return {
		text,
		isError: result.isError === true,
		data: result.structuredContent as any,
		meta: result._meta,
	};
}
