import path from "node:path";
import { viteSingleFile } from "vite-plugin-singlefile";
import { defineConfig } from "vite-plus";

/** Bundles the chart into one HTML file that the Worker serves as an MCP resource. */
export default defineConfig({
	root: path.join(import.meta.dirname, "src/chart"),
	plugins: [viteSingleFile()],
	build: {
		outDir: path.join(import.meta.dirname, "dist/chart"),
		emptyOutDir: true,
		target: "es2022",
	},
});
