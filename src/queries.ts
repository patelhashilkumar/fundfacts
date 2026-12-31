/** Every D1 read lives here. Each one adds to `rowsRead`, which the daily cap uses. */
import type { NavPoint } from "./returns.ts";

const FULL_DAY_MIN_ROWS = 5000;
/** The loader adds up to about 26 rows a day, so this covers more than two days of runs. */
const RECENT_RUNS = 60;
const ACTIVE_DAYS = 10;
const MAX_WORDS = 10;
const MIN_PREFIX = 3;
/** Enough for the largest fund house, and a ceiling on what one search can read. */
const MAX_MATCHES = 500;
const FILLER = new Set(["fund", "funds", "plan", "option", "scheme", "mutual"]);

export type Db = Pick<D1Database, "prepare">;

export type Fund = {
	code: number;
	name: string;
	category: string;
	plan: string;
	option: string;
	active: boolean;
	nav: number;
	navDate: string;
};

type FundRow = Omit<Fund, "active" | "navDate"> & { nav_date: string };

export class Reader {
	rowsRead = 0;
	private readonly db: Db;

	constructor(db: Db) {
		this.db = db;
	}

	async all<T>(sql: string, ...params: Array<string | number>): Promise<Array<T>> {
		const { results, meta } = await this.db
			.prepare(sql)
			.bind(...params)
			.all<T>();
		this.rowsRead += meta.rows_read;
		return results;
	}

	async first<T>(sql: string, ...params: Array<string | number>): Promise<T | null> {
		const rows = await this.all<T>(sql, ...params);
		return rows[0] ?? null;
	}
}

/** The newest day on which nearly every fund reported. Weekends and holidays do not count. */
export async function latestFullDay(reader: Reader): Promise<string | null> {
	const row = await reader.first<{ day: string | null }>(
		`SELECT MAX(nav_date) AS day FROM (SELECT * FROM load_runs ORDER BY id DESC LIMIT ${RECENT_RUNS})
		 WHERE status = 'ok' AND rows_seen >= ?`,
		FULL_DAY_MIN_ROWS,
	);
	return row?.day ?? null;
}

export async function lastLoad(
	reader: Reader,
): Promise<{ finishedAt: string; schemes: number } | null> {
	return reader.first(
		"SELECT finished_at AS finishedAt, funds_total AS schemes FROM load_runs WHERE status = 'ok' ORDER BY id DESC LIMIT 1",
	);
}

export type SearchQuery = { match: string; plan: string | null; option: string | null };

const COMPOUND = /\b(mid|small|large|flexi|multi|blue)\s*(cap|chip)\b/g;

const either = (joined: string) => {
	const spaced = joined.replace(/(cap|chip)$/, " $1");
	return `("${joined}"* OR "${spaced}"*)`;
};

/**
 * Turns free text into a safe full-text query, or null when nothing in it names a fund.
 * Plan and option words become filters, because about one regular plan in five does not say "Regular".
 */
export function parseQuery(input: string): SearchQuery | null {
	const text = input.toLowerCase().replaceAll(COMPOUND, "$1$2");
	const words = (text.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_WORDS);
	let plan: string | null = null;
	let option: string | null = null;
	const terms: Array<string> = [];
	for (const [i, word] of words.entries()) {
		if (word === "direct" || word === "regular") {
			plan = word;
		} else if (word === "growth") {
			option = word;
		} else if (word === "idcw" || (word === "dividend" && words[i + 1] !== "yield")) {
			option = "idcw";
		} else if (/^(?:mid|small|large|flexi|multi)cap$|^bluechip$/.test(word)) {
			terms.push(either(word));
		} else if (!FILLER.has(word)) {
			// Short words must match whole, or "gr" would read most of the index.
			terms.push(word.length < MIN_PREFIX ? `"${word}"` : `"${word}"*`);
		}
	}
	return terms.length === 0 ? null : { match: terms.join(" AND "), plan, option };
}

const daysBefore = (date: string, days: number) =>
	new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);

function toFund({ nav_date: navDate, ...row }: FundRow, latestDay: string): Fund {
	return { ...row, navDate, active: navDate >= daysBefore(latestDay, ACTIVE_DAYS) };
}

/** Active funds first, then best text match. Never by return. */
export async function searchFunds(
	reader: Reader,
	query: string,
	limit: number,
	latestDay: string,
): Promise<Array<Fund>> {
	const parsed = parseQuery(query);
	if (parsed === null) {
		return [];
	}
	const rows = await reader.all<FundRow>(
		`SELECT f.code, f.name, f.category, f.plan, f.option, f.nav, f.nav_date
		 FROM (SELECT rowid AS id, rank AS score FROM funds_fts WHERE funds_fts MATCH ?1 LIMIT ${MAX_MATCHES}) AS m
		 JOIN funds AS f ON f.code = m.id
		 WHERE (?4 = '' OR f.plan = ?4) AND (?5 = '' OR f.option = ?5)
		 ORDER BY f.nav_date >= ?2 DESC, m.score, f.code LIMIT ?3`,
		parsed.match,
		daysBefore(latestDay, ACTIVE_DAYS),
		limit,
		parsed.plan ?? "",
		parsed.option ?? "",
	);
	return rows.map((row) => toFund(row, latestDay));
}

export async function getFund(
	reader: Reader,
	code: number,
	latestDay: string,
): Promise<Fund | null> {
	const row = await reader.first<FundRow>(
		"SELECT code, name, category, plan, option, nav, nav_date FROM funds WHERE code = ?",
		code,
	);
	return row && toFund(row, latestDay);
}

/** The NAV on a date, or the last one before it. Reads one row. */
export async function navAt(reader: Reader, code: number, date: string): Promise<NavPoint | null> {
	return reader.first(
		`SELECT nav_date AS date, nav FROM nav_history
		 WHERE code = ? AND nav_date <= ? ORDER BY nav_date DESC LIMIT 1`,
		code,
		date,
	);
}

export async function firstNavDate(reader: Reader, code: number): Promise<string | null> {
	const row = await reader.first<{ date: string }>(
		"SELECT nav_date AS date FROM nav_history WHERE code = ? ORDER BY nav_date LIMIT 1",
		code,
	);
	return row?.date ?? null;
}

/** The start, the last NAV of each month in between, and the end. */
export async function series(
	reader: Reader,
	code: number,
	start: NavPoint,
	end: NavPoint,
): Promise<Array<NavPoint>> {
	const months = await reader.all<NavPoint>(
		`SELECT MAX(nav_date) AS date, nav FROM nav_history
		 WHERE code = ? AND nav_date > ? AND nav_date < ?
		 GROUP BY substr(nav_date, 1, 7) ORDER BY date`,
		code,
		start.date,
		end.date,
	);
	// The end stands for its own month.
	const between = months.filter((point) => point.date.slice(0, 7) !== end.date.slice(0, 7));
	return [start, ...between, end];
}

export function isQuotaError(error: unknown): boolean {
	return /exceeded D1's free tier daily row (?:read|write) limit/.test(String(error));
}
