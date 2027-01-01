/** The assistant window at the top of the page. The answers are written here; every number is worked out from real prices. */
import { chart, percent, short } from "./chart.js";
import { change, monthAt, yearly } from "./series.js";
import { make, rupees } from "./text.js";

const $ = (id) => document.getElementById(id);
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const THINK_MS = 650;
const funds = await (await fetch("/funds.json")).json();
const fund = (code) => funds.find((one) => one.code === code);
const longDay = (text) => new Date(`${text}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function table(list) {
	const rows = make("div", undefined, "rows");
	rows.append(
		...list.map((one, n) => {
			const row = make("div", undefined, `key c${n}`);
			row.append(make("span", short(one.name)), make("span", `${rupees(one.nav[0])} to ${rupees(one.nav.at(-1))}`, "from"), make("b", percent(change(one.nav))));
			return row;
		}),
	);
	return rows;
}

const QUESTIONS = [
	{
		title: "Compare three funds",
		ask: "Compare Parag Parikh Flexi Cap, HDFC Flexi Cap and Kotak Flexi Cap over the last five years.",
		tool: "compare_funds",
		answer() {
			const list = [122639, 118955, 120166].map(fund);
			const { day, nav } = list[1];
			return [make("p", `From ${monthAt(day, nav.length, 0)} to ${monthAt(day, nav.length, nav.length - 1)}, each fund starting at 100:`), chart(list, { height: 230 }), table(list)];
		},
	},
	{
		title: "One fund’s return",
		ask: "How did UTI Nifty 50 Index Fund do since January 2022?",
		tool: "calculate_return",
		answer() {
			const one = fund(120716);
			const text = make("p");
			text.append("It went ", change(one.nav) < 0 ? "down " : "up ", make("b", percent(change(one.nav))), `, or ${percent(yearly(one.nav))} a year. The NAV was ${rupees(one.nav[0])} at the end of January 2022 and ${rupees(one.nav.at(-1))} on ${longDay(one.day)}.`);
			return [text, chart([one], { height: 260 })];
		},
	},
	{
		title: "Latest price",
		ask: "What is the NAV of Axis Bluechip, direct plan, growth?",
		tool: "get_nav",
		answer() {
			const one = fund(120465);
			return [make("p", "That fund is now called Axis Large Cap Fund. Its latest price is"), make("p", rupees(one.nav.at(-1)), "huge"), make("p", `for ${longDay(one.day)}. Direct Plan, Growth option.`)];
		},
	},
	{
		title: "Which one should I buy?",
		ask: "Which of these funds should I buy?",
		answer: () => [make("p", "I can’t tell you that. FundFacts gives facts, and never advice.", "large"), make("p", "I can show what each fund did between two dates, and what its price is today. Past returns do not predict future returns.")],
	},
];

let turn = 0;
function show(index) {
	turn += 1;
	const mine = turn;
	const { ask, tool, answer } = QUESTIONS[index];
	for (const [i, button] of [...$("questions").children].entries()) button.setAttribute("aria-pressed", String(i === index));
	const me = make("p", ask, "me");
	const reply = make("div", undefined, "reply");
	const used = make("p", undefined, "used");
	if (tool) used.append(make("span", "FundFacts"), make("code", tool));
	$("chat").replaceChildren(me, reply);
	const finish = () => {
		if (mine !== turn) return;
		reply.replaceChildren(...(tool ? [used] : []), ...answer());
		reply.classList.add("in");
	};
	if (isStill || index === 0 && mine === 1) return finish();
	reply.append(make("p", "…", "thinking"));
	setTimeout(finish, THINK_MS);
}
$("questions").append(
	...QUESTIONS.map(({ title }, i) => {
		const button = make("button", title);
		button.type = "button";
		button.addEventListener("click", () => show(i));
		return button;
	}),
);
show(0);

/** The saved prices of a fund, for the lookup further down. */
export const savedPrices = (code) => fund(code);

/** Funds to start from, each with the shape of its last five years. */
export function starters(onPick) {
	const box = make("div", undefined, "starters");
	box.append(
		...[122639, 125497, 118955, 120716, 127042, 118778].map(fund).map((one) => {
			const button = make("button");
			button.type = "button";
			const [low, high] = [Math.min(...one.nav), Math.max(...one.nav)];
			const d = one.nav.map((price, i) => `${i ? "L" : "M"}${((i / (one.nav.length - 1)) * 118 + 1).toFixed(1)} ${(33 - ((price - low) / (high - low)) * 30).toFixed(1)}`).join("");
			const picture = document.createElementNS("http://www.w3.org/2000/svg", "svg");
			picture.setAttribute("viewBox", "0 0 120 36");
			picture.setAttribute("aria-hidden", "true");
			const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
			line.setAttribute("d", d);
			line.setAttribute("class", "line c0");
			picture.append(line);
			button.append(make("span", short(one.name)), picture);
			button.addEventListener("click", () => onPick(one));
			return button;
		}),
	);
	return box;
}
