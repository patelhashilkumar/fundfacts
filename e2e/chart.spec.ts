/** Runs the built chart inside a tiny stand-in for an assistant that supports MCP Apps. */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const chart = readFileSync("dist/chart/index.html", "utf8");
const NASTY = "<img src=x onerror=alert(1)>";
const names = [
	"Axis Large Cap Fund - Direct Plan - Growth",
	NASTY,
	"Third Fund",
	"Fourth",
	"Fifth",
];
const series = names.map((name, i) => ({
	code: i + 1,
	name,
	points: Array.from({ length: 61 }, (_, month) => ({
		date: new Date(Date.UTC(2021, 12 + month, 0)).toISOString().slice(0, 10),
		nav: (20 + i * 30) * (1 + (month * (i + 1)) / 150 + Math.sin(month / 4 + i) / 12),
	})),
}));
const result = {
	content: [{ type: "text", text: "text answer" }],
	structuredContent: {
		dataDate: "2026-12-30",
		notice: "Past returns do not predict future returns.",
		notes: [],
		rows: series.map(({ code }) => ({ code, change: code * 10 })),
	},
	_meta: { series },
};

for (const theme of ["light", "dark"]) {
	for (const width of [360, 800]) {
		test(`five funds, ${theme}, ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 760 });
			page.on("dialog", () => {
				throw new Error("A fund name ran as code");
			});
			await page.setContent(
				"<style>body{margin:0}iframe{border:0;width:100%;height:740px}</style>",
			);
			await page.evaluate(
				({ html, toolResult, hostTheme }) => {
					const frame = document.createElement("iframe");
					window.addEventListener("message", ({ data, source }) => {
						const reply = (message: object) =>
							(source as Window).postMessage({ jsonrpc: "2.0", ...message }, "*");
						if (data.method === "ui/initialize") {
							reply({
								id: data.id,
								result: {
									protocolVersion: data.params.protocolVersion,
									hostInfo: { name: "test-host", version: "1" },
									hostCapabilities: {},
									hostContext: { theme: hostTheme },
								},
							});
						} else if (data.method === "ui/notifications/initialized") {
							reply({ method: "ui/notifications/tool-result", params: toolResult });
						}
					});
					frame.srcdoc = html;
					document.body.append(frame);
				},
				{ html: chart, toolResult: result, hostTheme: theme },
			);
			const view = page.frameLocator("iframe");
			await expect(view.locator("path.series")).toHaveCount(5);
			await expect(view.locator("#legend")).toContainText(NASTY);
			await expect(view.locator("img")).toHaveCount(0);
			await expect(view.locator("#notice")).toContainText("Data date: 2026-12-30");
			const overflow = await view
				.locator("html")
				.evaluate((root) => root.scrollWidth - root.clientWidth);
			expect(overflow).toBe(0);
			await view.locator("svg").hover({ position: { x: 150, y: 90 } });
			await expect(view.locator("#tip")).toBeVisible();
			await expect(view.locator("#tip li")).toHaveCount(5);
			await page.screenshot({ path: `test-results/chart-${theme}-${width}.png` });
		});
	}
}
