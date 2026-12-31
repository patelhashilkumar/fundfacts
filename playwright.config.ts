import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: "e2e",
	retries: 2,
	use: {
		baseURL: process.env.BASE_URL ?? "https://fundfacts.your-people.workers.dev",
		viewport: { width: 360, height: 740 },
	},
});
