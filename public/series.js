/** Sums for the charts on the page. No DOM. Tested by test/series.test.ts. */

/** Prices as if every fund had started at 100. */
export const indexed = (nav) => nav.map((price) => (price / nav[0]) * 100);

/** The change from the first price to the last, as a share: 0.5 is 50% up. */
export const change = (nav) => nav.at(-1) / nav[0] - 1;

/** The same change for each year, when the prices are one month apart. */
export const yearly = (nav) => (1 + change(nav)) ** (12 / (nav.length - 1)) - 1;

/** The month of point `i` in a list of `count` month-end prices that ends on `lastDay`. */
export function monthAt(lastDay, count, i) {
	const [year, month] = lastDay.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Two to five round values inside the range from low to high. */
export function marks(low, high) {
	const rough = (high - low || 1) / 4;
	const power = 10 ** Math.floor(Math.log10(rough));
	const step = [1, 2, 2.5, 5, 10].find((size) => size * power >= rough) * power;
	const list = [];
	for (let mark = Math.ceil(low / step) * step; mark <= high + step * 0.001; mark += step) list.push(Number(mark.toFixed(6)));
	return list;
}
