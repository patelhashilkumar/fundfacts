import { expect, test } from "@playwright/test";

test("the home page works on a small phone", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("status")).toContainText(/Latest NAV date: \d/);
	await expect(page.getByRole("link", { name: "NAV data via mfnav.in" })).toBeVisible();
	await expect(page.getByText("Facts only, not investment advice.")).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBe(0);
});

test("the health check is green", async ({ request }) => {
	const response = await request.get("/health");
	expect(response.status()).toBe(200);
	expect(await response.json()).toMatchObject({ status: "ok" });
});
