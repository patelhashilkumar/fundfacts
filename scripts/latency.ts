/** Times 100 live tool calls, paced to stay under the visitor limit. Saves results/latency.json. */
import { writeFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const url = process.env.MCP_URL ?? "https://fundfacts.your-people.workers.dev/mcp";
const CALLS = 100;
const GAP_MS = 550;
const range = { from: "2026-12-28", to: "2026-12-30" };
const calls: Array<[string, Record<string, unknown>]> = [
	["search_funds", { query: "axis large cap" }],
	["get_nav", { code: 120_465 }],
	["calculate_return", { code: 120_465, ...range }],
	["compare_funds", { codes: [120_465, 112_277], ...range }],
	["get_data_status", {}],
];

const client = new Client(
	{ name: "latency", version: "1.0.0" },
	{ versionNegotiation: { mode: "auto" } },
);
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
const times: Record<string, Array<number>> = {};
for (let i = 0; i < CALLS; i += 1) {
	const [name, args] = calls[i % calls.length];
	const start = performance.now();
	const result = await client.callTool({ name, arguments: args });
	(times[name] ??= []).push(performance.now() - start);
	if (result.isError === true) {
		throw new Error(`${name} failed: ${JSON.stringify(result.content)}`);
	}
	await new Promise((done) => {
		setTimeout(done, GAP_MS);
	});
}
await client.close();

const at = (values: Array<number>, share: number) =>
	Math.round([...values].sort((a, b) => a - b)[Math.ceil(values.length * share) - 1] ?? 0);
const summary = (values: Array<number>) => ({
	calls: values.length,
	median_ms: at(values, 0.5),
	p95_ms: at(values, 0.95),
});
const report = {
	measured_at: new Date().toISOString(),
	from: "one laptop in India, including network time",
	all: summary(Object.values(times).flat()),
	tools: Object.fromEntries(Object.entries(times).map(([name, values]) => [name, summary(values)])),
};
writeFileSync("results/latency.json", `${JSON.stringify(report, null, 2)}\n`);
console.log(report.all);
