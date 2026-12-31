import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { health } from "../src/health.ts";

const NOW = new Date("2026-12-31T09:00:00Z");

async function addRun(navDate: string, { rows = 8333, status = "ok" } = {}) {
	await env.DB.prepare(
		`INSERT INTO load_runs (kind, nav_date, rows_seen, rows_written, status, funds_total, funds_active, finished_at)
		 VALUES ('daily', ?, ?, 0, ?, 10, 9, '2026-12-31T02:17:00Z')`,
	)
		.bind(navDate, rows, status)
		.run();
}

beforeEach(async () => {
	await env.DB.exec("DELETE FROM load_runs");
});

describe("health", () => {
	it("is ok when the data is 5 days old", async () => {
		await addRun("2026-12-26");
		expect(await health(env.DB, NOW)).toEqual({
			status: "ok",
			latestNavDate: "2026-12-26",
			ageDays: 5,
			lastLoad: "2026-12-31T02:17:00Z",
		});
	});

	it("is stale at 6 days", async () => {
		await addRun("2026-12-25");
		expect(await health(env.DB, NOW)).toMatchObject({ status: "stale", ageDays: 6 });
	});

	it("ignores held days and quiet weekends", async () => {
		await addRun("2026-12-24");
		await addRun("2026-12-27", { rows: 707 });
		await addRun("2026-12-30", { status: "held" });
		expect(await health(env.DB, NOW)).toMatchObject({ latestNavDate: "2026-12-24" });
	});

	it("is empty before the first load", async () => {
		expect(await health(env.DB, NOW)).toMatchObject({ status: "empty", latestNavDate: null });
	});

	it("reports a used-up D1 quota", async () => {
		const error = "D1_ERROR: Your account has exceeded D1's free tier daily row read limit.";
		const broken = {
			prepare(): never {
				throw new Error(error);
			},
		};
		expect(await health(broken, NOW)).toMatchObject({ status: "quota" });
	});
});

describe("routes", () => {
	it("answers 503 on /health when there is no data, so monitoring raises an alert", async () => {
		const response = await exports.default.fetch("https://example.com/health");
		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({ status: "empty" });
	});

	it("answers 200 on /health with fresh data", async () => {
		await addRun(new Date().toISOString().slice(0, 10));
		const response = await exports.default.fetch("https://example.com/health");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-store");
	});

	it("answers 404 elsewhere", async () => {
		expect((await exports.default.fetch("https://example.com/nope")).status).toBe(404);
	});
});
