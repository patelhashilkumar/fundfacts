/**
 * Writes 20 returns to results/returns-check.csv, for checking by hand in a spreadsheet.
 * Column K is empty for your own yearly return: =((E2/D2)^(365/F2)-1)*100
 */
import { writeFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const url = process.env.MCP_URL ?? "http://localhost:5173/mcp";
const codes = [120465, 112277, 122639, 125497, 118955, 118989, 118778, 120716, 118825, 127042];
const periods = [
	["2021-12-31", "2026-12-30"],
	["2024-09-30", "2025-02-28"],
] as const;

const client = new Client(
	{ name: "returns-check", version: "1.0.0" },
	{ versionNegotiation: { mode: "auto" } },
);
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
const rows = [
	"code,used_from,used_to,start_nav,end_nav,days,change_percent,cagr_percent,your_days,your_change,your_cagr",
];
for (const code of codes) {
	for (const [from, to] of periods) {
		const result = await client.callTool({
			name: "calculate_return",
			arguments: { code, from, to },
		});
		const data: any = result.structuredContent;
		if (!data) {
			throw new Error(JSON.stringify(result.content));
		}
		const { usedDates, startNav, endNav, days, change, cagr } = data;
		rows.push(
			[
				code,
				usedDates.from,
				usedDates.to,
				startNav,
				endNav,
				days,
				change,
				cagr ?? "",
				"",
				"",
				"",
			].join(),
		);
	}
}
await client.close();
writeFileSync("results/returns-check.csv", `${rows.join("\n")}\n`);
console.log(`${rows.length - 1} returns written`);
