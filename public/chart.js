/** A line chart that answers to the pointer and the arrow keys. Every line can also be read as text. */
import { change, indexed, marks, monthAt } from "./series.js";
import { make, rupees } from "./text.js";

const SVG = "http://www.w3.org/2000/svg";
const PAD = { top: 14, right: 10, bottom: 26, left: 46 };
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const percent = (share) => `${share > 0 ? "+" : ""}${(share * 100).toFixed(1)}%`;

function draw(tag, attributes, text) {
	const element = document.createElementNS(SVG, tag);
	for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
	if (text !== undefined) element.textContent = text;
	return element;
}

/** `funds` is a list of { name, day, nav }. Two or more are drawn as if they had all started at 100. */
export function chart(funds, { height = 260, isDrawn = true } = {}) {
	const isMany = funds.length > 1;
	const box = make("figure", undefined, "chart");
	const lines = funds.map(({ nav }) => (isMany ? indexed(nav) : nav));
	const count = lines[0].length;
	const day = funds[0].day;
	const [low, high] = [Math.min(...lines.flat()), Math.max(...lines.flat())];
	const room = (high - low) * 0.06;
	const stage = make("div", undefined, "stage");
	const tip = make("div", undefined, "tip");
	tip.hidden = true;
	stage.tabIndex = 0;
	stage.setAttribute("role", "img");
	stage.setAttribute("aria-label", `${funds.map((fund) => `${fund.name}: ${rupees(fund.nav[0])} in ${monthAt(day, count, 0)}, ${rupees(fund.nav.at(-1))} in ${monthAt(day, count, count - 1)}, ${percent(change(fund.nav))}`).join(". ")}.`);
	box.append(stage);
	let at = -1;
	let hasDrawn = !isDrawn || isStill;

	const paint = () => {
		const width = stage.clientWidth;
		if (!width) return;
		const x = (i) => PAD.left + (i / (count - 1)) * (width - PAD.left - PAD.right);
		const y = (value) => PAD.top + (1 - (value - low + room) / (high - low + room * 2)) * (height - PAD.top - PAD.bottom);
		const picture = draw("svg", { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" });
		for (const mark of marks(low, high)) {
			picture.append(draw("line", { class: "grid", x1: PAD.left, x2: width - PAD.right, y1: y(mark), y2: y(mark) }), draw("text", { x: PAD.left - 10, y: y(mark) + 4, "text-anchor": "end" }, isMany ? String(mark) : `₹${mark.toLocaleString("en-IN")}`));
		}
		const years = width < 420 ? 2 : 1;
		for (let i = 0; i < count; i += 12 * years) picture.append(draw("text", { x: x(i), y: height - 6, "text-anchor": i ? "middle" : "start" }, monthAt(day, count, i).split(" ")[1]));
		for (const [n, line] of lines.entries()) {
			const d = line.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(value).toFixed(1)}`).join("");
			if (!isMany) picture.append(draw("path", { class: "fill", d: `${d}L${x(count - 1)} ${height - PAD.bottom}L${x(0)} ${height - PAD.bottom}Z` }));
			picture.append(draw("path", { class: `line c${n}`, d, pathLength: 1 }));
		}
		const cross = draw("g", { class: "cross", visibility: "hidden" });
		cross.append(draw("line", { y1: PAD.top, y2: height - PAD.bottom }), ...lines.map((_, n) => draw("circle", { class: `c${n}`, r: 5 })));
		picture.append(cross);
		stage.replaceChildren(picture, tip);
		if (!hasDrawn) picture.classList.add("drawing");
		hasDrawn = true;
		stage.point = (i) => {
			at = Math.max(0, Math.min(count - 1, i));
			cross.setAttribute("visibility", "visible");
			cross.firstChild.setAttribute("x1", x(at));
			cross.firstChild.setAttribute("x2", x(at));
			for (const [n, line] of lines.entries()) {
				cross.children[n + 1].setAttribute("cx", x(at));
				cross.children[n + 1].setAttribute("cy", y(line[at]));
			}
			tip.replaceChildren(make("b", monthAt(day, count, at)), ...funds.map((fund, n) => {
				const row = make("span", undefined, `key c${n}`);
				row.append(isMany ? short(fund.name) : "NAV", make("i", rupees(fund.nav[at])));
				return row;
			}));
			tip.hidden = false;
			const side = x(at) > width / 2 ? x(at) - tip.offsetWidth - 16 : x(at) + 16;
			tip.style.transform = `translate(${Math.max(0, side)}px, ${PAD.top}px)`;
		};
		stage.leave = () => {
			at = -1;
			cross.setAttribute("visibility", "hidden");
			tip.hidden = true;
		};
		stage.find = (event) => Math.round(((event.clientX - stage.getBoundingClientRect().left - PAD.left) / (width - PAD.left - PAD.right)) * (count - 1));
	};
	stage.addEventListener("pointermove", (event) => stage.point(stage.find(event)));
	stage.addEventListener("pointerdown", (event) => stage.point(stage.find(event)));
	stage.addEventListener("pointerleave", () => stage.leave());
	stage.addEventListener("blur", () => stage.leave());
	stage.addEventListener("keydown", (event) => {
		const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (!step) return;
		event.preventDefault();
		stage.point(at < 0 ? count - 1 : at + step);
	});
	new ResizeObserver(paint).observe(stage);
	return box;
}

/** "Parag Parikh Flexi Cap Fund - Direct" is too long for a small label. */
export const short = (name) => name.replace(/ Fund.*$/, "");
