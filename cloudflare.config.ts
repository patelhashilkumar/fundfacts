import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "fundfacts",
		compatibilityDate: "2026-12-17",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
		},
		env: {
			DB: bindings.d1({ id: "a715f70b-4db3-4dc8-bcb4-b77ed76cd361", name: "fundfacts" }),
		},
	},
});
