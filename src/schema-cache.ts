import type { z } from "zod";

const TARGET = { target: "draft-2020-12" } as const;

/**
 * The MCP library rebuilds each tool's JSON Schema on every request, which used about half of the
 * 10 ms of CPU a free request gets. This builds it once, when the Worker starts.
 */
export function buildOnce(schema: z.ZodType): void {
	const standard = schema["~standard"];
	const { input, output } = standard.jsonSchema;
	const built = { input: input(TARGET), output: output(TARGET) };
	Object.defineProperty(standard, "jsonSchema", {
		value: {
			input: (options: typeof TARGET) =>
				options.target === TARGET.target ? built.input : input(options),
			output: (options: typeof TARGET) =>
				options.target === TARGET.target ? built.output : output(options),
		},
	});
}
