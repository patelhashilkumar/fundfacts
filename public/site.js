import { make, rupees } from "./text.js";

// The page works without its movement and its charts, so a failure there must not stop anything.
let moves = {};
let demo = {};
let turn = 0; // counts the questions, so that a late answer to an old one is dropped
import("./motion.js").then((loaded) => (moves = loaded), (error) => console.warn("No movement here", error));
import("./demo.js").then((loaded) => {
	demo = loaded;
	if (turn === 0) $("answer").append(demo.starters((fund) => void open(fund, fund.name)));
}, (error) => {
	console.warn("No example here", error);
	$("chat").textContent = "The example could not be loaded. The lookup further down still works.";
});

const $ = (id) => document.getElementById(id);
const longDay = (text) => new Date(`${text}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
// The first load of older prices is spread over the free daily limit (see .github/workflows/backfill.yml).
$("loading").hidden = Date.now() > Date.UTC(2027, 0, 16);
/* How fresh the data is */
fetch("/health")
	.then((answer) => answer.json())
	.then((health) => {
		$("status").textContent = health.latestNavDate
			? `Latest NAV date: ${longDay(health.latestNavDate)}${health.status === "stale" ? ". The daily update is running late." : ""}`
			: health.status === "quota"
				? "Today's free data limit is used up. It resets at 00:00 UTC (05:30 IST)."
				: health.status
					? "No data has been loaded yet."
					: "The data status is not available right now.";
	})
	.catch(() => {
		$("status").textContent = "The data status is not available right now.";
	});

/* The lookup, over the same MCP endpoint that assistants use */
/** An error that the server explained in words for people. Any other error gets a general message. */
class Told extends Error {}
async function call(name, args) {
	const answer = await fetch("/mcp", {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
	});
	const text = await answer.text();
	const body = JSON.parse(text.match(/^data: (.*)$/m)?.[1] ?? text);
	if (body.error) throw new Told(body.error.message);
	return body.result;
}

function wait() {
	turn += 1;
	// The button that was pressed is about to go, so the keyboard stays in the answer.
	if ($("answer").contains(document.activeElement)) $("answer").focus({ preventScroll: true });
	$("answer").replaceChildren(make("p", "Asking the server…", "empty"));
	return turn;
}
const failed = (error) => $("answer").replaceChildren(make("p", error instanceof Told ? error.message : "The server did not answer. Please try again.", "empty"));

async function search(query) {
	const mine = wait();
	try {
		const result = await call("search_funds", { query });
		if (mine !== turn) return;
		const found = result.structuredContent?.funds ?? [];
		if (found.length === 0) {
			$("answer").replaceChildren(make("p", result.isError ? result.content[0].text : "No fund matches that name. Try fewer words, such as the fund house and one more word.", "empty"));
			return;
		}
		const list = make("ul");
		for (const fund of found) {
			const button = make("button", fund.name);
			button.type = "button";
			button.append(make("small", fund.category));
			button.addEventListener("click", () => void open(fund, query));
			const row = make("li");
			row.append(button);
			list.append(row);
		}
		$("answer").replaceChildren(make("h3", "Pick a fund"), list);
		moves.dealOut?.([...list.children]);
	} catch (error) {
		if (mine === turn) failed(error);
	}
}

/** In the server's own words, except while the first load is still going on. */
function sayReturn({ isError, content }) {
	const [said] = content[0].text.split("\n");
	return isError && said.startsWith("FundFacts has NAVs for this fund from")
		? "The server does not have five years of prices for this fund yet, so it gives no return."
		: said;
}

async function open(fund, query) {
	const mine = wait();
	try {
		const nav = await call("get_nav", { code: fund.code });
		const { navDate, nav: price, name = fund.name, category = fund.category } = nav.structuredContent ?? {};
		if (!navDate) throw new Told(nav.content[0].text);
		const from = `${Number(navDate.slice(0, 4)) - 5}${navDate.slice(4)}`;
		const past = await call("calculate_return", { code: fund.code, from, to: navDate }).catch(() => null);
		if (mine !== turn) return;
		const back = make("button", "All results", "back");
		back.type = "button";
		back.addEventListener("click", () => void search(query));
		const facts = make("div", undefined, "facts");
		facts.append(make("h3", name), make("p", category, "kind"), make("p", rupees(price), "huge"), make("p", `NAV on ${longDay(navDate)}`), make("p", past ? sayReturn(past) : "The five-year return could not be read. Please try again.", "change"), make("p", "Past returns do not predict future returns.", "fine"));
		const saved = demo.savedPrices?.(fund.code);
		const shown = [back, facts];
		if (saved) {
			const { chart } = await import("./chart.js");
			const picture = make("div", undefined, "past");
			picture.append(make("p", "Month-end prices saved with this page, January 2022 to December 2026"), chart([saved], { height: 300 }));
			shown.push(picture);
		}
		$("answer").replaceChildren(...shown);
		moves.arrive?.(facts);
	} catch (error) {
		if (mine === turn) failed(error);
	}
}
$("search").addEventListener("submit", (event) => {
	event.preventDefault();
	const query = $("query").value.trim();
	if (query) void search(query);
});
for (const button of document.querySelectorAll(".tries button")) {
	button.addEventListener("click", () => {
		$("query").value = button.textContent;
		void search(button.textContent);
	});
}

for (const button of document.querySelectorAll("[data-copy]")) {
	button.addEventListener("click", async () => {
		const from = $(button.dataset.copy);
		const done = await navigator.clipboard.writeText(from.textContent).then(() => true, () => false);
		if (!done) getSelection().selectAllChildren(from);
		button.textContent = done ? "Copied" : "Selected";
		setTimeout(() => (button.textContent = "Copy"), 2000);
	});
}
