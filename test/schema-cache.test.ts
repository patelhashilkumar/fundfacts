import { expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { buildOnce } from "../src/schema-cache.ts";

it("builds a schema's JSON once and keeps the same answer", () => {
	const schema = z.object({ code: z.number().int().describe("Fund code") });
	const expected = schema["~standard"].jsonSchema.input({ target: "draft-2020-12" });
	const spy = vi.spyOn(schema["~standard"].jsonSchema, "input");
	buildOnce(schema);
	const cached = schema["~standard"].jsonSchema;
	expect(cached.input({ target: "draft-2020-12" })).toEqual(expected);
	expect(cached.input({ target: "draft-2020-12" })).toBe(cached.input({ target: "draft-2020-12" }));
	expect(spy).toHaveBeenCalledTimes(1);
});
