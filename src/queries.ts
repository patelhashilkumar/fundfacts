/** Every D1 read lives here. */

export type Db = Pick<D1Database, "prepare">;

const FULL_DAY_MIN_ROWS = 5000;

/** The newest day on which nearly every fund reported. Weekends and holidays do not count. */
export async function latestFullDay(db: Db): Promise<string | null> {
	const row = await db
		.prepare("SELECT MAX(nav_date) AS day FROM load_runs WHERE status = 'ok' AND rows_seen >= ?")
		.bind(FULL_DAY_MIN_ROWS)
		.first<{ day: string | null }>();
	return row?.day ?? null;
}

export async function lastLoad(db: Db): Promise<string | null> {
	const row = await db
		.prepare("SELECT finished_at FROM load_runs ORDER BY id DESC LIMIT 1")
		.first<{ finished_at: string }>();
	return row?.finished_at ?? null;
}

export function isQuotaError(error: unknown): boolean {
	return /exceeded D1's free tier daily row (read|write) limit/.test(String(error));
}
