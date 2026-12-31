/** The chart that opens inside the assistant. All outside text goes in as text, never as HTML. */
import {
	App,
	applyDocumentTheme,
	applyHostFonts,
	applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import type { McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { z } from "zod";
import type { Line, Series } from "./model.ts";
import { buildChart, MARGIN, monthLabel, valueAt } from "./model.ts";

const SVG = "http://www.w3.org/2000/svg";
const HEIGHT = 240;
const MIN_WIDTH = 240;
const TIP_WIDTH = 220;

const resultSchema = z.object({
	structuredContent: z.object({
		dataDate: z.string(),
		notice: z.string(),
		notes: z.array(z.string()),
		rows: z.array(z.object({ code: z.number(), change: z.number().optional() })),
	}),
	_meta: z.object({
		series: z.array(
			z.object({
				code: z.number(),
				name: z.string(),
				points: z.array(z.object({ date: z.string(), nav: z.number() })).min(1),
			}),
		),
	}),
});

type Result = z.output<typeof resultSchema>;

function byId(id: string): HTMLElement {
	const element = document.getElementById(id);
	if (element === null) {
		throw new Error(`Missing #${id}`);
	}
	return element;
}

function html(tag: string, text = "", className = ""): HTMLElement {
	const element = document.createElement(tag);
	element.textContent = text;
	if (className !== "") {
		element.className = className;
	}
	return element;
}

function svg(tag: string, attributes: Record<string, string | number>, text = ""): SVGElement {
	const element = document.createElementNS(SVG, tag);
	for (const [name, value] of Object.entries(attributes)) {
		element.setAttribute(name, String(value));
	}
	element.textContent = text;
	return element;
}

const color = (index: number) => `var(--s${index + 1})`;

function keyItem(index: number, name: string, value: string): HTMLElement {
	const item = html("li");
	const key = html("i", "", "key");
	key.style.background = color(index);
	item.append(key, html("span", name), html("b", value));
	return item;
}

function drawTable(series: Array<Series>, lines: Array<Line>): void {
	const dates = [
		...new Set(lines.flatMap((line) => line.values.map((point) => point.date))),
	].sort();
	const head = html("tr");
	head.append(html("th", "Date"), ...series.map((fund) => html("th", fund.name)));
	const rows = dates.map((date) => {
		const row = html("tr");
		const cells = lines.map((line) => {
			const point = line.values.find((value) => value.date === date);
			return html("td", point ? point.value.toFixed(1) : "");
		});
		row.append(html("td", date), ...cells);
		return row;
	});
	byId("table").replaceChildren(head, ...rows);
	byId("data").hidden = false;
}

function addHover(picture: SVGElement, plot: HTMLElement, lines: Array<Line>, width: number): void {
	const points = lines.flatMap((line) => line.values).sort((a, b) => a.x - b.x);
	const stops = points.filter((point, i) => point.date !== points[i - 1]?.date);
	const cursor = svg("g", { visibility: "hidden" });
	picture.append(cursor);
	const tip = html("div");
	tip.id = "tip";
	tip.hidden = true;
	plot.append(tip);
	let at = stops.length;

	const hide = () => {
		cursor.setAttribute("visibility", "hidden");
		tip.hidden = true;
	};
	const show = (index: number) => {
		at = Math.max(0, Math.min(stops.length - 1, index));
		const stop = stops[at];
		if (!stop) {
			return;
		}
		const found = lines.map((line) => valueAt(line, stop.date));
		cursor.replaceChildren(
			svg("line", {
				class: "grid",
				x1: stop.x,
				x2: stop.x,
				y1: MARGIN.top,
				y2: HEIGHT - MARGIN.bottom,
			}),
			...found.flatMap((point, i) =>
				point
					? [svg("circle", { class: "dot", cx: stop.x, cy: point.y, r: 5, fill: color(i) })]
					: [],
			),
		);
		cursor.setAttribute("visibility", "visible");
		const list = html("ul");
		list.append(
			...lines.flatMap((line, i) => {
				const point = found[i];
				return point ? [keyItem(i, line.name, point.value.toFixed(1))] : [];
			}),
		);
		tip.replaceChildren(html("div", stop.date), list);
		tip.hidden = false;
		const left = stop.x > width / 2 ? stop.x - tip.offsetWidth - 10 : stop.x + 10;
		tip.style.left = `${Math.max(0, Math.min(left, width - Math.min(TIP_WIDTH, tip.offsetWidth)))}px`;
	};

	picture.addEventListener("pointermove", (event) => {
		const x = event.clientX - picture.getBoundingClientRect().left;
		let nearest = 0;
		for (const [i, stop] of stops.entries()) {
			if (Math.abs(stop.x - x) < Math.abs((stops[nearest]?.x ?? 0) - x)) {
				nearest = i;
			}
		}
		show(nearest);
	});
	picture.addEventListener("pointerleave", hide);
	picture.addEventListener("blur", hide);
	picture.addEventListener("keydown", (event) => {
		if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
			event.preventDefault();
			show(at + (event.key === "ArrowLeft" ? -1 : 1));
		}
	});
}

function drawPlot(series: Array<Series>): Array<Line> {
	const plot = byId("plot");
	const width = Math.max(MIN_WIDTH, plot.clientWidth);
	const { lines, xTicks, yTicks } = buildChart(series, { width, height: HEIGHT });
	const picture = svg("svg", {
		viewBox: `0 0 ${width} ${HEIGHT}`,
		height: HEIGHT,
		role: "img",
		tabindex: 0,
		"aria-label": `Line chart of ${series.length} funds, each starting at 100. Use the left and right arrow keys, or open the table below.`,
	});
	for (const { at, label } of yTicks) {
		picture.append(
			svg("line", {
				class: label === "100" ? "start" : "grid",
				x1: MARGIN.left,
				x2: width - MARGIN.right,
				y1: at,
				y2: at,
			}),
			svg("text", { x: MARGIN.left - 6, y: at + 4, "text-anchor": "end" }, label),
		);
	}
	for (const [i, { at, label }] of xTicks.entries()) {
		const anchor = i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle";
		picture.append(svg("text", { x: at, y: HEIGHT - 6, "text-anchor": anchor }, label));
	}
	for (const [i, line] of lines.entries()) {
		const last = line.values.at(-1);
		if (line.path !== "") {
			picture.append(svg("path", { class: "series", d: line.path, stroke: color(i) }));
		}
		if (last) {
			picture.append(svg("circle", { class: "dot", cx: last.x, cy: last.y, r: 5, fill: color(i) }));
		}
	}
	plot.replaceChildren(picture);
	addHover(picture, plot, lines, width);
	return lines;
}

function render({ structuredContent, _meta: { series } }: Result): void {
	const dates = series.flatMap((fund) => fund.points.map((point) => point.date)).sort();
	byId("title").textContent = "How each fund's NAV changed";
	byId("sub").textContent =
		`Start = 100. ${monthLabel(dates[0] ?? "")} to ${monthLabel(dates.at(-1) ?? "")}. In the order asked, not ranked.`;
	byId("legend").replaceChildren(
		...series.map((fund, i) => {
			const change = structuredContent.rows.find((row) => row.code === fund.code)?.change ?? 0;
			return keyItem(i, fund.name, `${change > 0 ? "+" : ""}${change}%`);
		}),
	);
	byId("notes").textContent = structuredContent.notes.join(" ");
	byId("notice").textContent =
		`Data date: ${structuredContent.dataDate}. ${structuredContent.notice}`;
	drawTable(series, drawPlot(series));
}

function applyContext(context: McpUiHostContext | undefined): void {
	if (context?.theme) {
		applyDocumentTheme(context.theme);
	}
	if (context?.styles?.variables) {
		applyHostStyleVariables(context.styles.variables);
	}
	if (context?.styles?.css?.fonts) {
		applyHostFonts(context.styles.css.fonts);
	}
}

const app = new App({ name: "FundFacts comparison", version: "1.0.0" });
let latest: Result | null = null;

app.ontoolresult = (message) => {
	const parsed = resultSchema.safeParse(message);
	if (parsed.success) {
		latest = parsed.data;
		render(latest);
	} else {
		byId("title").textContent = "There is no chart for this result. The answer is in the chat.";
	}
};
app.onhostcontextchanged = applyContext;

let drawnWidth = 0;
new ResizeObserver(() => {
	const width = byId("plot").clientWidth;
	if (latest && width !== drawnWidth) {
		drawnWidth = width;
		drawPlot(latest._meta.series);
	}
}).observe(byId("plot"));

await app.connect();
applyContext(app.getHostContext());
