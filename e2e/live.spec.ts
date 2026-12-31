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
