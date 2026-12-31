/** Pure geometry for the comparison chart. No DOM. */
import type { NavPoint } from "../returns.ts";

export type Series = { code: number; name: string; points: Array<NavPoint> };
export type Placed = { date: string; value: number; x: number; y: number };
export type Line = { code: number; name: string; path: string; values: Array<Placed> };
export type Tick = { at: number; label: string };
export type Chart = { lines: Array<Line>; xTicks: Array<Tick>; yTicks: Array<Tick> };

export const MARGIN = { top: 12, right: 14, bottom: 26, left: 40 };

const START = 100;
const Y_TICKS = 4;
const MIN_X_TICK_GAP = 90;
const NICE_STEPS = [1, 2, 2.5, 5, 10];
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

export function monthLabel(date: string): string {
	return `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

const DAY_LABELS_UNDER_DAYS = 120;
const DAY_MS = 86_400_000;

function dayLabel(date: string): string {
	return `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}

function niceStep(range: number): number {
	const rough = range / Y_TICKS;
	const power = 10 ** Math.floor(Math.log10(rough));
	return (NICE_STEPS.find((step) => step * power >= rough) ?? 10) * power;
}

export function buildChart(
	series: Array<Series>,
	{ width, height }: { width: number; height: number },
): Chart {
	const indexed = series.map(({ code, name, points }) => ({
		code,
		name,
		points: points.map(({ date, nav }) => ({
			date,
			value: round((nav / (points[0]?.nav ?? nav)) * START, 2),
		})),
	}));
	const all = indexed.flatMap((line) => line.points);
	const times = all.map((point) => Date.parse(point.date));
	const values = [START, ...all.map((point) => point.value)];

	const [firstTime, lastTime] = [Math.min(...times), Math.max(...times)];
	const span = lastTime - firstTime || 1;
	const plotWidth = width - MARGIN.left - MARGIN.right;
	const xAt = (time: number) => round(MARGIN.left + ((time - firstTime) / span) * plotWidth);

	const [low, high] = [Math.min(...values), Math.max(...values)];
	const step = niceStep(high - low || START / 10);
	const bottom = Math.floor(low / step) * step;
	const top = Math.max(Math.ceil(high / step) * step, bottom + step);
	const plotHeight = height - MARGIN.top - MARGIN.bottom;
	const yAt = (value: number) => round(MARGIN.top + ((top - value) / (top - bottom)) * plotHeight);

	const lines = indexed.map(({ code, name, points }) => {
		const placed = points.map((point) => ({
			...point,
			x: xAt(Date.parse(point.date)),
			y: yAt(point.value),
		}));
		const path =
			placed.length < 2
				? ""
				: placed.map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join("");
		return { code, name, path, values: placed };
	});

	const yTicks: Array<Tick> = [];
	for (let value = bottom; value <= top + step / 2; value += step) {
		yTicks.push({ at: yAt(value), label: String(round(value, step < 1 ? 2 : 1)) });
	}
	const gaps = Math.max(1, Math.min(5, Math.floor(plotWidth / MIN_X_TICK_GAP)));
	const label = span < DAY_LABELS_UNDER_DAYS * DAY_MS ? dayLabel : monthLabel;
	const allTicks = Array.from({ length: gaps + 1 }, (_, i) => {
		const time = firstTime + (span * i) / gaps;
		return { at: xAt(time), label: label(new Date(time).toISOString()) };
	});
	const xTicks = allTicks.filter((tick, i) => tick.label !== allTicks[i - 1]?.label);
	return { lines, xTicks, yTicks };
}

export function valueAt(line: Line, date: string): Placed | null {
	return line.values.findLast((point) => point.date <= date) ?? null;
}
