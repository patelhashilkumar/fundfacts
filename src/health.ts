import type { Db } from "./queries.ts";
import { isQuotaError, lastLoad, latestFullDay, Reader } from "./queries.ts";

const STALE_AFTER_DAYS = 5;
const DAY_MS = 86_400_000;

export type Health = {
	status: "ok" | "stale" | "empty" | "quota";
	latestNavDate: string | null;
	ageDays: number | null;
	lastLoad: string | null;
};

export async function health(db: Db, now: Date): Promise<Health> {
	try {
		const reader = new Reader(db);
		const latestNavDate = await latestFullDay(reader);
		const loadedAt = (await lastLoad(reader))?.finishedAt ?? null;
		if (latestNavDate === null) {
			return { status: "empty", latestNavDate, ageDays: null, lastLoad: loadedAt };
		}
		const today = Date.parse(now.toISOString().slice(0, 10));
		const ageDays = (today - Date.parse(latestNavDate)) / DAY_MS;
		const status = ageDays > STALE_AFTER_DAYS ? "stale" : "ok";
		return { status, latestNavDate, ageDays, lastLoad: loadedAt };
	} catch (error) {
		if (!isQuotaError(error)) {
			throw error;
		}
		return { status: "quota", latestNavDate: null, ageDays: null, lastLoad: null };
	}
}
