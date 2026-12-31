/** Caps that keep FundFacts inside the free plan it shares with other projects. */

export const DAILY_CALLS = 10_000;
export const DAILY_ROWS_READ = 2_000_000;
export const MAX_BODY_BYTES = 16_384;
export const RETRY_SECONDS = 60;

const IPV6_NETWORK_GROUPS = 4;
const IPV6_GROUPS = 8;

export const today = (now: Date) => now.toISOString().slice(0, 10);

/** One IPv6 household gets a whole /64, so only the first four groups count. */
function network(address: string): string {
	if (!address.includes(":")) {
		return address;
	}
	const [head = "", tail] = address.toLowerCase().split("::");
	const left = head === "" ? [] : head.split(":");
	const right = tail === undefined || tail === "" ? [] : tail.split(":");
	const zeros = Array.from({ length: IPV6_GROUPS - left.length - right.length }, () => "0");
	return [...left, ...zeros, ...right]
		.slice(0, IPV6_NETWORK_GROUPS)
		.map((group) => Number.parseInt(group, 16).toString(16))
		.join(":");
}

export async function visitorKey(request: Request, salt: string): Promise<string> {
	const address = network(request.headers.get("cf-connecting-ip") ?? "unknown");
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + address));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function resetText(now: Date): string {
	const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
	const minutes = Math.ceil((next - now.getTime()) / 60_000);
	return `resets at 00:00 UTC (05:30 IST), in ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Counted for every call up front. Most calls read fewer rows, so they need only one write. */
const ROWS_PER_CALL = 100;

type Usage = { calls: number; rows_read: number };

const isOver = (usage: Usage) => usage.calls > DAILY_CALLS || usage.rows_read > DAILY_ROWS_READ;

/** Takes one call from today's allowance before any work is done. False when none is left. */
export async function reserveCall(db: D1Database, now: Date): Promise<boolean> {
	const day = today(now);
	const used = await db
		.prepare("SELECT calls, rows_read FROM usage WHERE day = ?")
		.bind(day)
		.first<Usage>();
	// Checked before writing, so refused calls cannot use up the daily writes.
	if (used && (used.calls >= DAILY_CALLS || used.rows_read >= DAILY_ROWS_READ)) {
		return false;
	}
	try {
		const reserved = await db
			.prepare(
				`INSERT INTO usage (day, calls, rows_read) VALUES (?1, 1, ${ROWS_PER_CALL})
				 ON CONFLICT(day) DO UPDATE SET calls = calls + 1, rows_read = rows_read + ${ROWS_PER_CALL}
				 RETURNING calls, rows_read`,
			)
			.bind(day)
			.first<Usage>();
		return reserved === null || !isOver(reserved);
	} catch (error) {
		// Losing a count must not lose an answer.
		console.warn("usage was not recorded", String(error));
		return true;
	}
}

/** Runs after the answer is sent, and only for calls that read more than was reserved. */
export async function recordExtraRows(db: D1Database, now: Date, rowsRead: number): Promise<void> {
	if (rowsRead <= ROWS_PER_CALL) {
		return;
	}
	try {
		await db
			.prepare("UPDATE usage SET rows_read = rows_read + ? WHERE day = ?")
			.bind(rowsRead - ROWS_PER_CALL, today(now))
			.run();
	} catch (error) {
		console.warn("usage was not recorded", String(error));
	}
}
