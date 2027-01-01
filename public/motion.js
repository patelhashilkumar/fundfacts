/** The movement of the page. Small and quick: nothing waits for it, and nothing is hidden when it cannot load. */
import { animate, inView, Lenis, stagger } from "./vendor/motion.js";

const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const OUT = [0.22, 1, 0.36, 1];

/** Takes the steps out of a mouse wheel. Quick enough that the page never feels late. */
export const lenis = isStill ? undefined : new Lenis({ autoRaf: true, anchors: true, allowNestedScroll: true, lerp: 0.17 });

const rise = (items, options = {}) => animate(items, { opacity: [0, 1], y: [18, 0] }, { duration: 0.7, ease: OUT, delay: stagger(0.07), ...options });
export const arrive = (box) => !isStill && rise([...box.children], { duration: 0.5, delay: stagger(0.05) });
export const dealOut = (rows) => !isStill && rows.length && rise(rows, { duration: 0.4, delay: stagger(0.03) });

if (!isStill) {
	rise(document.querySelectorAll(".hero h1, .hero .lead, .hero .go, #status"));
	animate(".frame", { opacity: [0, 1], y: [60, 0] }, { duration: 1.1, ease: OUT, delay: 0.25 });

	// A block below the fold comes in once, when it is reached.
	for (const block of document.querySelectorAll("[data-rise]")) {
		const items = block.dataset.rise === "children" ? [...block.children] : [block];
		if (block.getBoundingClientRect().top < innerHeight) continue;
		animate(items, { opacity: 0 }, { duration: 0 });
		inView(block, () => void rise(items), { margin: "0px 0px -12% 0px" });
	}
}
// The small pictures in the cards play once, when they are seen.
for (const card of document.querySelectorAll(".card")) {
	if (isStill) break;
	card.classList.add("waiting");
	inView(card, () => card.classList.remove("waiting"), { amount: 0.5 });
}
