import { expect, test } from "@playwright/test";

test("the home page works on a small phone", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("status")).toContainText(/Latest NAV date: \d|free data limit/);
	await expect(page.getByRole("link", { name: "NAV data via mfnav.in" })).toBeVisible();
	await expect(page.getByText("Facts only, not investment advice.")).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBe(0);
});

// Old data or a used-up quota is not the new code's fault, so neither may block a deploy.
test("the health check answers", async ({ request }) => {
	const response = await request.get("/health");
	expect(["ok", "stale", "quota"]).toContain((await response.json()).status);
});

test("an assistant can list the tools and call one", async ({ request }) => {
	const post = async (method: string, params: object) => {
		const response = await request.post("/mcp", {
			headers: { accept: "application/json, text/event-stream" },
			data: { jsonrpc: "2.0", id: 1, method, params },
		});
		return response.text();
	};
	const tools = await post("tools/list", {});
	for (const name of ["search_funds", "get_nav", "calculate_return", "compare_funds"]) {
		expect(tools).toContain(name);
	}
	const answer = await post("tools/call", { name: "get_nav", arguments: { code: 120465 } });
	expect(answer).toMatch(/Axis Large Cap Fund|free daily limit/);
});

test("every heading can be read after scrolling to it, and nothing breaks on the way", async ({
	page,
}) => {
	const errors: Array<string> = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto("/");
	const headings = page.locator("main h2:visible");
	for (let i = 0; i < (await headings.count()); i += 1) {
		const heading = headings.nth(i);
		await heading.evaluate((box) => box.scrollIntoView({ block: "center", behavior: "instant" }));
		const faintest = () =>
			heading.evaluate((box) => {
				let least = 1;
				for (const part of [box, ...box.querySelectorAll("*")]) {
					const { opacity, scale, transform } = getComputedStyle(part);
					least = Math.min(least, Number(opacity));
					// A word that stands below its clipped box cannot be read either.
					const [inner, outer] = [
						part.getBoundingClientRect(),
						part.parentElement?.getBoundingClientRect(),
					];
					if (part.closest(".word") && outer && inner.top > outer.bottom - 4) {
						least = 0;
					}
					if (scale === "0" || /^matrix\(0, 0, 0, 0/.test(transform)) {
						least = 0;
					}
				}
				return least;
			});
		await expect.poll(faintest, { timeout: 6000 }).toBeGreaterThan(0.95);
	}
	expect(errors).toEqual([]);
});

test("with less motion, nothing covers the main button", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	const button = page.getByRole("link", { name: "Connect your assistant" });
	await button.scrollIntoViewIfNeeded();
	const isOnTop = await button.evaluate((link) => {
		const { left, top, width, height } = link.getBoundingClientRect();
		return document.elementFromPoint(left + width / 2, top + height / 2) === link;
	});
	expect(isOnTop).toBe(true);
});

test("the page still works when its movement cannot load", async ({ page }) => {
	await page.route("**/vendor/motion.js", (route) => route.abort());
	await page.goto("/");
	await expect(page.getByRole("status")).toContainText(/Latest NAV date|free data limit/);
});
