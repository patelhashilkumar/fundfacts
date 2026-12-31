import { make, rupees } from "./text.js";

const $ = (id) => document.getElementById(id);
/* The mountains. A picture for each moment of the sunrise; scrolling moves the sun. */
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const shape = matchMedia("(max-aspect-ratio: 4/5)");
const pick = () => (shape.matches ? { name: "tall", frames: 24, width: 720, height: 1200 } : { name: "wide", frames: 40, width: 1600, height: 900 });
let SET = pick();
const FIRST_LIGHT = 0.3; // where the sun waits for the first scroll
const STILL_AT = 0.55;
const DAY_FROM = 0.5; // from here the snow is bright, and the words turn dark
const FOLLOW = 4;
const [far, near] = [$("far"), $("near")];
const [behind, before] = [far.getContext("2d"), near.getContext("2d")];
let frames = [];
let fit = { x: 0, y: 0, scale: 1 };
let sun = isStill ? STILL_AT : 0;
let drawn = -1;

const picture = (src) =>
	new Promise((done, fail) => {
		const image = new Image();
		image.onload = () => done(image);
		image.onerror = fail;
		image.src = src;
	});
const loadRidges = async () => (await fetch(`/scene/${SET.name}-lines.json`)).json();
let matte = await picture(`/scene/${SET.name}-matte.webp`);

/** The nearest picture that has arrived. */
function frameAt(index) {
	for (let away = 0; away < SET.frames; away += 1) {
		const found = frames[index - away] ?? frames[index + away];
		if (found) return found;
	}
	return undefined;
}

function paint() {
	const at = sun * (SET.frames - 1);
	const [one, two] = [frameAt(Math.floor(at)), frameAt(Math.ceil(at))];
	if (!one) return;
	const box = [fit.x, fit.y, SET.width * fit.scale, SET.height * fit.scale];
	for (const pen of [behind, before]) {
		pen.globalCompositeOperation = "source-over";
		pen.globalAlpha = 1;
		pen.clearRect(0, 0, far.width, far.height);
		pen.drawImage(one, ...box);
		pen.globalAlpha = at % 1;
		if (two && two !== one) pen.drawImage(two, ...box);
	}
	before.globalAlpha = 1;
	before.globalCompositeOperation = "destination-in";
	before.drawImage(matte, ...box);
	drawn = sun;
}

/* A fund's price, traced along its ridge */
const [funds, firstRidges] = await Promise.all([fetch("/funds.json").then((answer) => answer.json()), loadRidges()]);
let ridges = firstRidges;
let chosen = ridges.at(-1);
let month = 59;
const trail = $("trail");
const place = ([x, y]) => [(fit.x + x * SET.width * fit.scale) / fit.dots, (fit.y + y * SET.height * fit.scale) / fit.dots];
const monthName = (lastDay, back) => {
	const day = new Date(`${lastDay}T00:00:00Z`);
	return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - back, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
};
const shortName = (fund) => fund.name.replace(/ Fund.*$/, "");
function mark() {
	const fund = funds.find((one) => one.code === chosen.code);
	const points = chosen.at.map(place);
	const seen = points.findLastIndex(([x]) => x < far.clientWidth - 24);
	const i = Math.min(month, seen);
	const [x, y] = points[i];
	trail.querySelector("g").setAttribute("transform", `translate(${x} ${y})`);
	const flag = $("flag");
	flag.children[0].textContent = rupees(fund.nav[i]);
	flag.children[1].textContent = monthName(fund.day, 59 - i);
	flag.children[2].textContent = shortName(fund);
	flag.style.translate = `${Math.max(12, Math.min(far.clientWidth - flag.offsetWidth - 12, x - flag.offsetWidth / 2))}px ${SET.name === "tall" ? y + 22 : y - flag.offsetHeight - 26}px`;
}
function trace(isNew) {
	const d = chosen.at.map(place).map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
	for (const path of trail.querySelectorAll("path")) {
		path.setAttribute("d", d);
		if (isNew && !isStill) {
			const long = path.getTotalLength();
			path.animate([{ strokeDasharray: `${long} ${long}`, strokeDashoffset: long }, { strokeDasharray: `${long} ${long}`, strokeDashoffset: 0 }], { duration: 1600, easing: "cubic-bezier(.65,0,.35,1)" });
		}
	}
	mark();
	const fund = funds.find((one) => one.code === chosen.code);
	const [low, high] = [Math.min(...fund.nav), Math.max(...fund.nav)];
	$("traced").textContent = `${shortName(fund)}: ${rupees(fund.nav[0])} in ${monthName(fund.day, 59)}, ${rupees(fund.nav.at(-1))} in ${monthName(fund.day, 0)}. Lowest month-end price ${rupees(low)}, highest ${rupees(high)}.`;
}
$("ridges").append(
	...ridges.toReversed().map((ridge) => {
		const fund = funds.find((one) => one.code === ridge.code);
		const button = make("button", shortName(fund));
		button.type = "button";
		button.setAttribute("aria-pressed", String(ridge.code === chosen.code));
		button.addEventListener("click", () => {
			chosen = ridges.find((one) => one.code === ridge.code);
			month = 59;
			for (const other of $("ridges").children) other.setAttribute("aria-pressed", String(other === button));
			trace(true);
		});
		return button;
	}),
);
$("climb").addEventListener("pointermove", (event) => {
	const points = chosen.at.map(place);
	month = points.reduce((best, [x], i) => (Math.abs(x - event.clientX) < Math.abs(points[best][0] - event.clientX) ? i : best), 0);
	mark();
});

function measure() {
	const dots = Math.min(2, devicePixelRatio);
	for (const canvas of [far, near]) {
		canvas.width = canvas.clientWidth * dots;
		canvas.height = canvas.clientHeight * dots;
	}
	const scale = Math.max(far.width / SET.width, far.height / SET.height);
	fit = { dots, scale, x: (far.width - SET.width * scale) / 2, y: (far.height - SET.height * scale) * 0.4 };
	document.documentElement.style.setProperty("--summit", `${(fit.y + SET.height * scale * (SET.name === "tall" ? 0.36 : 0.12)) / dots}px`);
	paint();
	trace(false);
}
measure();
new ResizeObserver(measure).observe(far);

let last = 0;
function rise(now) {
	requestAnimationFrame(rise);
	const time = Math.min(0.05, (now - last) / 1000);
	last = now;
	const room = $("climb").offsetHeight - innerHeight;
	const part = Math.min(1, Math.max(0, scrollY / Math.max(1, room)));
	const goal = FIRST_LIGHT + (1 - FIRST_LIGHT) * part;
	sun += (goal - sun) * (1 - Math.exp(-time * (part > 0 ? FOLLOW * 2 : FOLLOW / 4)));
	$("climb").classList.toggle("day", sun > DAY_FROM);
	if (Math.abs(sun - drawn) > 0.0008) paint();
}

const file = (i) => `/scene/${SET.name}-${String(i).padStart(2, "0")}.webp`;
/** Loads the pictures of the current shape. The first one is shown before the rest arrive. */
async function loadFrames() {
	const mine = SET;
	const list = [];
	const start = isStill ? Math.round(STILL_AT * (mine.frames - 1)) : 0;
	list[start] = await picture(file(start));
	if (mine !== SET) return;
	frames = list;
	measure();
	if (isStill) return;
	// Every fourth picture first, so that the whole sunrise works early, then the ones between.
	const queue = [0, 2, 1, 3].flatMap((from) => Array.from({ length: Math.ceil((mine.frames - from) / 4) }, (_, i) => from + i * 4)).filter((i) => i !== start);
	const lane = async () => {
		for (let i = queue.shift(); i !== undefined && mine === SET; i = queue.shift()) {
			list[i] = await picture(file(i)).catch(() => undefined);
			drawn = -1;
		}
	};
	for (let n = 0; n < 4; n += 1) void lane();
}
// A turned phone gets the pictures of the other shape.
shape.addEventListener("change", async () => {
	SET = pick();
	const mine = SET;
	const [newMatte, newRidges] = await Promise.all([picture(`/scene/${mine.name}-matte.webp`), loadRidges()]);
	if (mine !== SET) return;
	matte = newMatte;
	ridges = newRidges;
	chosen = ridges.find((one) => one.code === chosen.code);
	await loadFrames();
});

await loadFrames();
trace(true);
$("climb").classList.add("ready");
if (!isStill) requestAnimationFrame(rise);
