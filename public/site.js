import { make, rupees } from "./text.js";

// The page works without its movement, so a failure there must not stop anything.
let moves = {};
import("./motion.js").then((loaded) => (moves = loaded), (error) => console.warn("No movement here", error));

const $ = (id) => document.getElementById(id);
const longDay = (text) => new Date(`${text}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/* How fresh the data is */
fetch("/health")
	.then((answer) => answer.json())
	.then((health) => {
		$("status").textContent = health.latestNavDate
			? `Latest NAV date: ${longDay(health.latestNavDate)}${health.status === "stale" ? ". The daily update is running late." : ""}`
			: health.status === "quota"
				? "Today's free data limit is used up. It resets at 00:00 UTC (05:30 IST)."
				: "No data has been loaded yet.";
	})
	.catch(() => {
		$("status").textContent = "The data status is not available right now.";
	});

/* The lookup, over the same MCP endpoint that assistants use */
async function call(name, args) {
	const answer = await fetch("/mcp", {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
	});
	const text = await answer.text();
	const body = JSON.parse(text.match(/^data: (.*)$/m)?.[1] ?? text);
	if (body.error) throw new Error(body.error.message);
	return body.result;
}

let turn = 0;
function wait() {
	turn += 1;
	$("answer").replaceChildren(make("p", "Asking the server…", "empty"));
	return turn;
}
const failed = (error) => $("answer").replaceChildren(make("p", error?.message || "The server did not answer. Please try again.", "empty"));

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

async function open(fund, query) {
	const mine = wait();
	try {
		const nav = await call("get_nav", { code: fund.code });
		const { navDate, nav: price } = nav.structuredContent ?? {};
		if (!navDate) throw new Error(nav.content[0].text);
		const from = `${Number(navDate.slice(0, 4)) - 5}${navDate.slice(4)}`;
		const past = await call("calculate_return", { code: fund.code, from, to: navDate }).catch(() => null);
		if (mine !== turn) return;
		const back = make("button", "Back to the results", "back");
		back.type = "button";
		back.addEventListener("click", () => void search(query));
		const cost = make("p", rupees(price), "price");
		$("answer").replaceChildren(
			back,
			make("h3", fund.name),
			cost,
			make("p", `NAV on ${longDay(navDate)}`),
			make("p", past && !past.isError ? past.content[0].text.split("\n")[0] : "The five-year return is not ready for this fund. Older prices are still being loaded.", "change"),
			make("p", "Past returns do not predict future returns.", "fine"),
		);
		moves.reveal?.(cost);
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

$("copy").addEventListener("click", async () => {
	const done = await navigator.clipboard.writeText($("address").textContent).then(() => true, () => false);
	if (!done) getSelection().selectAllChildren($("address"));
	$("copy").textContent = done ? "Copied" : "Selected";
	setTimeout(() => ($("copy").textContent = "Copy"), 2000);
});

import("./scene.js").catch((error) => {
	console.warn("No mountains here", error);
	$("climb").classList.add("bare");
}); // the rest of the page works without them
