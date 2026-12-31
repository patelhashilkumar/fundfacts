import { env } from "cloudflare:workers";
import { health } from "./health.ts";

export default {
	async fetch(request) {
		const { pathname } = new URL(request.url);
		if (pathname === "/health") {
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
