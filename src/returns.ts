/** Pure return maths. No database, no imports. */

export type NavPoint = { date: string; nav: number };

export type ReturnResult = {
	startNav: number;
	endNav: number;
	days: number;
	/** Percent, two decimals: 25.99 means 25.99%. */
	change: number;
	/** Percent a year, or null for periods under 365 days. */
	cagr: number | null;
	usedDates: { from: string; to: string };
};

const DAY_MS = 86_400_000;
const YEAR_DAYS = 365;

const percent = (fraction: number) => Math.round(fraction * 10_000) / 100;

export function daysBetween(from: string, to: string): number {
	return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

export function computeReturn(start: NavPoint, end: NavPoint): ReturnResult {
	const days = daysBetween(start.date, end.date);
	const growth = end.nav / start.nav;
	return {
		startNav: start.nav,
		endNav: end.nav,
		days,
		change: percent(growth - 1),
		cagr: days < YEAR_DAYS ? null : percent(growth ** (YEAR_DAYS / days) - 1),
		usedDates: { from: start.date, to: end.date },
	};
}

/** The NAV that applied on a date: that day's, or the last one before it. */
export function navOnOrBefore(points: Array<NavPoint>, date: string): NavPoint | null {
	let found: NavPoint | null = null;
	for (const point of points) {
		if (point.date <= date && (found === null || point.date > found.date)) {
			found = point;
		}
	}
	return found;
}

// No fund moves this much between two month-ends. A unit split or merge does.
const LARGEST_FALL = 0.6;
const LARGEST_RISE = 1.7;

/** The two neighbouring NAVs between which the fund changed its unit value, or null. */
export function unitChange(points: Array<NavPoint>): [NavPoint, NavPoint] | null {
	for (const [i, after] of points.entries()) {
		const before = points[i - 1];
		if (before) {
			const ratio = after.nav / before.nav;
			if (ratio < LARGEST_FALL || ratio > LARGEST_RISE) {
				return [before, after];
			}
		}
	}
	return null;
}

export function refuseReason(option: string): string | null {
	if (option === "growth") {
		return null;
	}
	if (option === "idcw") {
		return "This is an IDCW plan. It pays money out, and its NAV drops after each payout, so a return worked out from NAVs would be misleading.";
	}
	return "FundFacts cannot confirm that this plan keeps all its gains, so it does not calculate a return for it.";
}

export function isRealDate(value: string): boolean {
	const parsed = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
