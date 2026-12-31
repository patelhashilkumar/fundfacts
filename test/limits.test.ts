import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DAILY_CALLS, DAILY_ROWS_READ, resetText, today, visitorKey } from "../src/limits.ts";
import { call, MCP_URL, seed } from "./seed.ts";

beforeEach(seed);

const from = (ip: string) => new Request(MCP_URL, { headers: { "cf-connecting-ip": ip } });

async function setUsage(calls: number, rowsRead: number, day = today(new Date())) {
	await env.DB.prepare("INSERT INTO usage (day, calls, rows_read) VALUES (?, ?, ?)")
		.bind(day, calls, rowsRead)
		.run();
}

describe("visitorKey", () => {
	it("never contains the address and depends on the salt", async () => {
		const key = await visitorKey(from("203.0.113.9"), "salt");
		expect(key).toMatch(/^[0-9a-f]{64}$/);
		expect(await visitorKey(from("203.0.113.9"), "other")).not.toBe(key);
		expect(await visitorKey(from("203.0.113.9"), "salt")).toBe(key);
	});

	it("treats one IPv6 network as one visitor", async () => {
		const a = await visitorKey(from("2001:db8:1:2:aaaa::1"), "salt");
		expect(await visitorKey(from("2001:db8:1:2:bbbb:cccc:dddd:1"), "salt")).toBe(a);
		expect(await visitorKey(from("2001:db8:1:3::1"), "salt")).not.toBe(a);
		expect(await visitorKey(from("2001:db8::1"), "salt")).toBe(
			await visitorKey(from("2001:db8:0:0:5::"), "salt"),
		);
	});
});

it("says when the limit resets, in UTC and Indian time", () => {
	expect(resetText(new Date("2026-12-31T20:48:00Z"))).toBe(
		"resets at 00:00 UTC (05:30 IST), in 3 h 12 min",
	);
});

describe("daily cap", () => {
	it("allows the last call and stops the next one", async () => {
		await setUsage(DAILY_CALLS - 1, 0);
		expect((await call("get_nav", { code: 120465 })).isError).toBe(false);
		await vi.waitFor(async () => {
			const { isError, text } = await call("get_nav", { code: 120465 });
			expect(isError).toBe(true);
			expect(text).toContain("daily limit");
			expect(text).toContain("resets at 00:00 UTC");
		});
	});

	it("cannot be passed by many calls at once", async () => {
		await setUsage(DAILY_CALLS - 2, 0);
		const results = await Promise.all(
			Array.from({ length: 8 }, () => call("get_nav", { code: 120465 })),
		);
		expect(results.filter((result) => !result.isError)).toHaveLength(2);
	});

	it("stops writing once the cap is reached", async () => {
		await setUsage(DAILY_CALLS, 0);
		await call("get_nav", { code: 120465 });
		const row = await env.DB.prepare("SELECT calls FROM usage").first();
		expect(row).toEqual({ calls: DAILY_CALLS });
	});

	it("stops when too many rows were read", async () => {
		await setUsage(1, DAILY_ROWS_READ);
		expect((await call("search_funds", { query: "axis" })).isError).toBe(true);
	});

	it("starts again on a new day", async () => {
		await setUsage(DAILY_CALLS, DAILY_ROWS_READ, "2020-01-01");
		expect((await call("get_nav", { code: 120465 })).isError).toBe(false);
	});

	it("counts calls and rows read", async () => {
		await call("search_funds", { query: "axis" });
		await vi.waitFor(async () => {
			const row = await env.DB.prepare("SELECT calls, rows_read FROM usage").first();
			expect(row).toMatchObject({ calls: 1 });
			expect(row?.rows_read).toBeGreaterThan(0);
		});
	});

	it("still answers when usage cannot be written", async () => {
		await env.DB.exec(
			"CREATE TRIGGER block_usage BEFORE INSERT ON usage BEGIN SELECT RAISE(ABORT, 'full'); END",
		);
		try {
			expect((await call("get_nav", { code: 120465 })).isError).toBe(false);
		} finally {
			await env.DB.exec("DROP TRIGGER block_usage");
		}
	});
});

function post(body: string, ip: string) {
	return exports.default.fetch(MCP_URL, {
		method: "POST",
		headers: { "content-type": "application/json", "cf-connecting-ip": ip },
		body,
	});
}

it("refuses a body over 16 KB", async () => {
	expect((await post("x".repeat(16_385), "203.0.113.50")).status).toBe(413);
});

it("slows down one visitor after 120 requests a minute, but not others", async () => {
	const statuses: Array<number> = [];
	for (let i = 0; i < 121; i += 1) {
		const response = await post("{}", "203.0.113.77");
		statuses.push(response.status);
		if (response.status === 429) {
			expect(response.headers.get("retry-after")).toBe("60");
		}
	}
	expect(statuses.slice(0, 120)).not.toContain(429);
	expect(statuses[120]).toBe(429);
	expect((await post("{}", "203.0.113.78")).status).not.toBe(429);
});
