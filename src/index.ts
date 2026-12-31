import { env } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { health } from "./health.ts";
import { MAX_BODY_BYTES, RETRY_SECONDS, visitorKey } from "./limits.ts";
import { createServer } from "./server.ts";

const mcp = createMcpHandler(createServer, {
	responseMode: "json",
	// Public, read-only and without a login, so any website may use it.
	allowedOriginHostnames: "*",
});

function refuse(status: number, message: string, headers: Record<string, string> = {}): Response {
	const body = { jsonrpc: "2.0", id: null, error: { code: -32_000, message } };
	return Response.json(body, {
		status,
		headers: { "access-control-allow-origin": "*", ...headers },
	});
}

async function handleMcp(request: Request, context: ExecutionContext): Promise<Response> {
	if (request.method !== "POST") {
		return mcp(request, env, context);
	}
	const { success } = await env.VISITOR_LIMIT.limit({
		key: await visitorKey(request, env.IP_SALT),
	});
	if (!success) {
		return refuse(429, "Too many requests. Please wait a minute.", {
			"retry-after": String(RETRY_SECONDS),
		});
	}
	if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
		return refuse(413, "The request is too large.");
	}
	const body = await request.arrayBuffer();
	if (body.byteLength > MAX_BODY_BYTES) {
		return refuse(413, "The request is too large.");
	}
	// The protocol dropped batches, and they would get around the visitor limit.
	if (new TextDecoder().decode(body).trimStart().startsWith("[")) {
		return refuse(400, "Send one request at a time.");
	}
	return mcp(new Request(request, { method: "POST", body }), env, context);
}

export default {
	async fetch(request, _env, context) {
		const { pathname } = new URL(request.url);
		if (pathname === "/mcp") {
			return handleMcp(request, context);
		}
		if (pathname === "/health") {
			const { success } = await env.VISITOR_LIMIT.limit({
				key: `health ${await visitorKey(request, env.IP_SALT)}`,
			});
			if (!success) {
				return refuse(429, "Too many requests. Please wait a minute.");
			}
			const report = await health(env.DB, new Date());
			// 503 lets a plain uptime monitor raise the alert.
			return Response.json(report, {
				status: report.status === "ok" ? 200 : 503,
				headers: { "cache-control": "no-store" },
			});
		}
		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler;
