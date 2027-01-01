/** The page's own files are plain JavaScript. */
declare module "*/series.js" {
	export function indexed(nav: Array<number>): Array<number>;
	export function change(nav: Array<number>): number;
	export function yearly(nav: Array<number>): number;
	export function monthAt(lastDay: string, count: number, i: number): string;
	export function marks(low: number, high: number): Array<number>;
}
