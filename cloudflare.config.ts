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
			// Random text mixed into visitor addresses before hashing. Set once with `cf workers secrets`.
			IP_SALT: bindings.secret(),
			// Approximate and per location. AI apps send many users from a few addresses, so keep it generous.
			VISITOR_LIMIT: bindings.rateLimit({ namespace: "7401", simple: { limit: 120, period: 60 } }),
		},
	},
});
