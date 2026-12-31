/** Checks a real older client (SDK v1) against a running server: node e2e/legacy-client.ts [url] */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = process.argv[2] ?? "https://fundfacts.your-people.workers.dev/mcp";
const client = new Client({ name: "legacy-check", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
const { tools } = await client.listTools();
const result = await client.callTool({
	name: "search_funds",
	arguments: { query: "axis bluechip" },
});
await client.close();
console.log(tools.map((tool) => tool.name).join(", "));
console.log(JSON.stringify(result.content).slice(0, 300));
if (tools.length !== 5 || result.isError === true) {
	throw new Error("The older client did not get five tools and a result.");
}
