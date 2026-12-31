const $ = (id) => document.getElementById(id);
const rupees = (value) => `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDay = (text) => new Date(`${text}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** Every answer is shown as text and never as HTML. */
function make(tag, text, name) {
	const element = document.createElement(tag);
	if (text !== undefined) element.textContent = text;
	if (name) element.className = name;
	return element;
}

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

/* The rosette. Like the engraving on a banknote, but the wave in every line is a fund's price history. */
const PETALS = 8;
const RINGS = 44;
const STEPS = 1200;
const MORPH_MS = 900;
const COLOURS = ["#24104f", "#5a3ea6", "#c2287e", "#ff8a00"];
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Prices from 0 to 1, read out and back so that the line closes on itself. */
function wave(prices) {
	const [low, high] = [Math.min(...prices), Math.max(...prices)];
	const last = prices.length - 1;
	return (turn) => {
		const at = (1 - Math.abs(((((turn % 1) + 1) % 1) * 2) - 1)) * last;
		const i = Math.min(last - 1, Math.floor(at));
		const price = prices[i] + (prices[i + 1] - prices[i]) * (at - i);
		return (price - low) / (high - low || 1);
	};
}

function engrave(canvas, height, way) {
	const size = canvas.clientWidth * Math.min(2, devicePixelRatio);
	if (canvas.width !== Math.round(size)) canvas.width = canvas.height = Math.round(size);
	const pen = canvas.getContext("2d");
	pen.clearRect(0, 0, size, size);
	pen.translate(size / 2, size / 2);
	const values = Array.from({ length: STEPS }, (_, i) => height((i / STEPS) * PETALS));
	const shift = STEPS / PETALS / RINGS;
	for (let ring = 0; ring < RINGS; ring += 1) {
		const part = ring / (RINGS - 1);
		const base = size * (0.15 + 0.2 * part);
		const swing = size * (0.03 + 0.1 * part);
		pen.beginPath();
		for (let i = 0; i <= STEPS; i += 1) {
			const value = values[(((i + Math.round(way * ring * shift * 1.5)) % STEPS) + STEPS) % STEPS];
			const angle = (i / STEPS) * Math.PI * 2;
			const far = base + swing * value;
			pen.lineTo(Math.cos(angle) * far, Math.sin(angle) * far);
		}
		pen.strokeStyle = COLOURS[Math.min(COLOURS.length - 1, Math.floor(part * COLOURS.length))];
		pen.globalAlpha = 0.62;
		pen.lineWidth = Math.max(0.8, size / 1100);
		pen.stroke();
	}
	pen.setTransform(1, 0, 0, 1, 0, 0);
}

const funds = await (await fetch("/funds.json")).json();
$("fund").append(...funds.map((fund, i) => new Option(fund.name.replace(/-Direct.*$/, ""), i)));
let shown = wave(funds[0].nav);
function paint(height) {
	engrave($("back"), height, -1);
	engrave($("front"), height, 1);
}
let morph = 0;
function showFund(index) {
	const fund = funds[index];
	const [from, to] = [shown, wave(fund.nav)];
	const start = performance.now();
	cancelAnimationFrame(morph);
	const step = (now) => {
		const time = isStill ? 1 : Math.min(1, Math.max(0, now - start) / MORPH_MS);
		const eased = time < 0.5 ? 4 * time ** 3 : 1 - (-2 * time + 2) ** 3 / 2;
		const mixed = (turn) => from(turn) * (1 - eased) + to(turn) * eased;
		shown = time < 1 ? mixed : to;
		paint(shown);
		if (time < 1) morph = requestAnimationFrame(step);
	};
	step(start);
	$("coin-nav").textContent = rupees(fund.nav.at(-1));
	$("coin-day").textContent = longDay(fund.day);
}
$("fund").addEventListener("change", (event) => showFund(event.target.value));
new ResizeObserver(() => paint(shown)).observe($("front"));
showFund(0);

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
		$("answer").replaceChildren(
			back,
			make("h3", fund.name),
			make("p", rupees(price), "price"),
			make("p", `NAV on ${longDay(navDate)}`),
			make("p", past && !past.isError ? past.content[0].text.split("\n")[0] : "The five-year return is not ready for this fund. Older prices are still being loaded.", "change"),
			make("p", "Past returns do not predict future returns.", "fine"),
		);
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
