/** Everything on the page that moves besides the mountains. Made with Motion and Lenis (see vendor/LICENSES.txt). */
import { animate, inView, Lenis, scroll, stagger } from "./vendor/motion.js";

const $ = (id) => document.getElementById(id);
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Smooth scrolling. It uses the browser's own scroll, so links, keys and sticky parts keep working. */
export const lenis = isStill ? undefined : new Lenis({ autoRaf: true, anchors: true, allowNestedScroll: true, lerp: 0.09 });

/** Puts each word (or letter) in its own box, so that it can move. The text stays the same for a screen reader. */
function split(element, by = "word") {
	const parts = [];
	const pieces = by === "word" ? element.textContent.split(/(\s+)/) : [...element.textContent];
	element.replaceChildren(
		...pieces.map((piece) => {
			if (!piece.trim()) return piece;
			const box = document.createElement("span");
			box.className = by;
			const inner = document.createElement("span");
			inner.textContent = piece;
			box.append(inner);
			parts.push(inner);
			return box;
		}),
	);
	return parts;
}

const RISE = [0.19, 1, 0.22, 1];
/** Words climb out from behind a line, like peaks out of the mist. */
function climb(element, options = {}) {
	return animate(split(element), { y: ["115%", "0%"] }, { duration: 1.1, ease: RISE, delay: stagger(0.055), ...options });
}

/** A price comes into focus. It never shows a number that is not the price. */
export function reveal(element) {
	if (!isStill) animate(element, { opacity: [0, 1], y: [40, 0], filter: ["blur(12px)", "blur(0px)"] }, { duration: 0.9, ease: RISE });
}

/** Rows that come in one after another. */
export function dealOut(rows) {
	if (!isStill && rows.length) animate(rows, { opacity: [0, 1], x: [-28, 0] }, { duration: 0.6, ease: RISE, delay: stagger(0.05) });
}

/** Snow in front of the mountains. It is blown aside when the page is scrolled. */
function snow(canvas) {
	const pen = canvas.getContext("2d");
	const flakes = Array.from({ length: canvas.clientWidth < 700 ? 60 : 130 }, () => ({ x: Math.random(), y: Math.random(), near: Math.random() ** 2, turn: Math.random() * 6 }));
	const fit = () => {
		canvas.width = canvas.clientWidth;
		canvas.height = canvas.clientHeight;
		pen.fillStyle = "#fff";
	};
	new ResizeObserver(fit).observe(canvas);
	let last = 0;
	const frame = (now) => {
		requestAnimationFrame(frame);
		const time = Math.min(0.05, (now - last) / 1000);
		last = now;
		if (document.hidden || scrollY > $("climb").offsetHeight) return;
		pen.clearRect(0, 0, canvas.width, canvas.height);
		const wind = (lenis?.velocity ?? 0) * 0.006;
		for (const one of flakes) {
			one.y = (one.y + (0.02 + one.near * 0.07 - wind * (0.3 + one.near)) * time + 1) % 1;
			one.x = (one.x + (Math.sin(now / 2400 + one.turn) * 0.012 + 0.012) * time + 1) % 1;
			pen.globalAlpha = 0.25 + one.near * 0.6;
			pen.beginPath();
			pen.arc(one.x * canvas.width, one.y * canvas.height, 0.7 + one.near * 2.6, 0, 7);
			pen.fill();
		}
	};
	requestAnimationFrame(frame);
}

if (!isStill) {
	snow($("snow"));
	climb($("title"), { delay: stagger(0.07, { startDelay: 0.5 }) });
	animate(document.querySelectorAll(".lead, .go, .map"), { opacity: [0, 1], y: [24, 0] }, { duration: 1, ease: RISE, delay: stagger(0.14, { startDelay: 1 }) });

	// The page below comes up over the mountains like a sheet of paper.
	const sheet = document.querySelector(".ask");
	scroll(animate(sheet, { borderRadius: ["5rem 5rem 0 0", "0rem 0rem 0 0"] }, { ease: "linear" }), { target: sheet, offset: ["start end", "start start"] });

	for (const title of document.querySelectorAll("#ask-title, #connect-title")) {
		const words = split(title);
		animate(words, { y: "115%" }, { duration: 0 });
		inView(title, () => void animate(words, { y: "0%" }, { duration: 1.2, ease: RISE, delay: stagger(0.08) }), { amount: 0.4 });
	}

	// The conversation happens when it is reached.
	const chat = document.querySelector(".chat");
	const [asked, answered] = chat.children;
	animate([asked, answered], { opacity: 0 }, { duration: 0 });
	inView(chat, () => {
		animate(asked, { opacity: [0, 1], scale: [0.7, 1], y: [30, 0] }, { type: "spring", bounce: 0.35, duration: 0.8 });
		answered.classList.add("typing");
		setTimeout(() => {
			answered.classList.remove("typing");
			animate(answered, { scale: [0.94, 1] }, { type: "spring", bounce: 0.4, duration: 0.6 });
		}, 1900);
		animate(answered, { opacity: [0, 1], scale: [0.7, 1], y: [20, 0] }, { type: "spring", bounce: 0.35, duration: 0.7, delay: 0.8 });
	}, { amount: 0.6 });

	const tools = document.querySelectorAll(".connect dl div");
	animate(tools, { opacity: 0 }, { duration: 0 });
	inView(".connect dl", () => void animate(tools, { opacity: 1, y: [50, 0] }, { duration: 0.9, ease: RISE, delay: stagger(0.12) }), { amount: 0.3 });

	// The one promise that matters most lights up word by word while it is read.
	const promise = document.querySelector(".never");
	const words = split(promise);
	scroll((part) => {
		for (const [i, word] of words.entries()) word.style.opacity = String(Math.min(1, Math.max(0.12, part * (words.length + 2) - i)));
	}, { target: promise, offset: ["start 0.92", "end 0.5"] });
}
