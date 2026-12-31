import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vite-plus/test";
import { connect, MCP_URL, seed } from "./seed.ts";

beforeAll(seed);

function post(body: object, headers: Record<string, string> = {}) {
	return exports.default.fetch(MCP_URL, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			host: new URL(MCP_URL).host,
			accept: "application/json, text/event-stream",
			...headers,
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
	});
}

const modern = (method: string) =>
	post(
		{
			method,
			params: {
				_meta: {
					"io.modelcontextprotocol/protocolVersion": "2026-07-28",
					"io.modelcontextprotocol/clientCapabilities": {},
				},
			},
		},
		{ "mcp-protocol-version": "2026-07-28", "mcp-method": method },
	);

it("lists exactly five read-only tools, in a fixed order, with full schemas", async () => {
	const client = await connect();
	const { tools } = await client.listTools();
	expect(tools.map((tool) => tool.name)).toEqual([
		"search_funds",
		"get_nav",
		"calculate_return",
		"compare_funds",
		"get_data_status",
	]);
	for (const tool of tools) {
		expect(tool.description?.length).toBeGreaterThan(40);
		expect(tool.inputSchema).toBeDefined();
		expect(tool.outputSchema).toBeDefined();
		expect(tool.annotations?.readOnlyHint).toBe(true);
	}
	await client.close();
});

it("answers server/discover with the 2026-07-28 version", async () => {
	const response = await modern("server/discover");
	expect(response.status).toBe(200);
	expect(await response.text()).toContain("2026-07-28");
});

it("tells clients they may cache the tool list for an hour", async () => {
	const response = await modern("tools/list");
	expect(await response.json()).toMatchObject({
		result: { ttlMs: 3_600_000, cacheScope: "public" },
	});
});

it("answers 404 for an unknown method", async () => {
	expect((await modern("no/such-method")).status).toBe(404);
});

it("still serves an older client that opens with initialize", async () => {
	const response = await post({
		method: "initialize",
		params: {
			protocolVersion: "2025-06-18",
			capabilities: {},
			clientInfo: { name: "old", version: "1" },
		},
	});
	expect(response.status).toBe(200);
	expect(await response.text()).toContain('"protocolVersion":"2025-06-18"');
});

it("links compare_funds to a chart the app can open", async () => {
	const client = await connect();
	const { tools } = await client.listTools();
	const tool = tools.find((item) => item.name === "compare_funds");
	expect(tool?._meta).toMatchObject({ ui: { resourceUri: "ui://fundfacts/compare.html" } });
	const { contents } = await client.readResource({ uri: "ui://fundfacts/compare.html" });
	expect(contents[0]).toMatchObject({ mimeType: "text/html;profile=mcp-app" });
	expect(JSON.stringify(contents[0])).toContain("<!doctype html>");
	await client.close();
});

it("refuses batches, which would get around the visitor limit", async () => {
	const response = await exports.default.fetch(MCP_URL, {
		method: "POST",
		headers: { "content-type": "application/json", host: new URL(MCP_URL).host },
		body: ` [${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })}]`,
	});
	expect(response.status).toBe(400);
});

it("lets browser-based clients on other sites connect", async () => {
	const origin = { origin: "https://assistant.example" };
	expect((await post({ method: "tools/list" }, origin)).status).toBe(200);
	const tooLarge = await post({ method: "x".repeat(17_000) }, origin);
	expect(tooLarge.status).toBe(413);
	expect(tooLarge.headers.get("access-control-allow-origin")).toBe("*");
});
