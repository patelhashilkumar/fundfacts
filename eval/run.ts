/**
 * Asks a model 50 questions with the real tool list and checks which tool it used and with what inputs.
 * Start the local server first (npm run setup), then: node --env-file=.env eval/run.ts <round> [--check]
 * Answers are cached in eval/cache, so an interrupted run continues where it stopped.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Message } from "./complete.ts";
import { complete, model } from "./complete.ts";
import type { Call, Expected } from "./score.ts";
import { score } from "./score.ts";

const MAX_STEPS = 4;
const TODAY = "2026-12-30";
const PAUSE_MS = 550;
const url = process.env.MCP_URL ?? "http://localhost:5173/mcp";
const round = process.argv[2] ?? "1";
const only = Number(process.env.LIMIT ?? 50);

type Question = { id: number; question: string; expect: Array<Expected> };
const questions: Array<Question> = readFileSync("eval/questions.jsonl", "utf8")
	.trim()
	.split("\n")
	.map((line) => JSON.parse(line));

const client = new Client(
	{ name: "eval", version: "1.0.0" },
	{ versionNegotiation: { mode: "auto" } },
);
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
const { tools } = await client.listTools();
const instructions = client.getInstructions() ?? "";

async function callTool(name: string, args: Record<string, unknown>) {
	await new Promise((done) => {
		setTimeout(done, PAUSE_MS);
	});
	const result = await client.callTool({ name, arguments: args });
	const content: Array<any> = result.content;
	const data: any = result.structuredContent;
	return {
		text: content.map((part) => part.text ?? "").join("\n"),
		isError: result.isError === true,
		found: data?.funds?.map((fund: { code: number }) => fund.code),
	};
}

if (process.argv.includes("--check")) {
	for (const { id, question, expect } of questions) {
		for (const { tool, args, finds } of expect) {
			if (finds === undefined) {
				const { text, isError } = await callTool(tool, { ...args });
				console.log(id, isError ? "ERROR" : "ok", question, "=>", text.split("\n")[0]);
			}
		}
	}
	await client.close();
	process.exit(0);
}

const list = tools.map(({ name, description, inputSchema }) => ({
	name,
	description,
	inputSchema,
}));
const system = `You are an assistant with these tools. Today is ${TODAY}.
${instructions}

Tools:
${JSON.stringify(list)}

Reply with one JSON step at a time: either call a tool, or give the final answer with action "answer".`;
const stepSchema = {
	anyOf: [
		...tools.map(({ name, inputSchema }) => ({
			type: "object",
			properties: { action: { const: name }, arguments: inputSchema },
			required: ["action", "arguments"],
			additionalProperties: false,
		})),
		{
			type: "object",
			properties: { action: { const: "answer" }, text: { type: "string" } },
			required: ["action", "text"],
			additionalProperties: false,
		},
	],
};

async function ask(question: string) {
	const messages: Array<Message> = [
		{ role: "system", content: system },
		{ role: "user", content: question },
	];
	const calls: Array<Call> = [];
	for (let step = 0; step < MAX_STEPS; step += 1) {
		let reply: any;
		try {
			reply = await complete(messages, stepSchema);
		} catch (error) {
			if (error instanceof SyntaxError) {
				return { calls, answer: "(the model's reply was cut off)" };
			}
			throw error;
		}
		if (reply.action === "answer") {
			return { calls, answer: String(reply.text) };
		}
		const { text, found } = await callTool(reply.action, reply.arguments);
		calls.push({ tool: reply.action, args: reply.arguments, ...(found && { found }) });
		messages.push(
			{ role: "assistant", content: JSON.stringify(reply) },
			{ role: "user", content: `Tool result:\n${text}` },
		);
	}
	return { calls, answer: "(no answer after 4 steps)" };
}

mkdirSync("eval/cache", { recursive: true });
const details = [];
for (const { id, question, expect } of questions.slice(0, only)) {
	const key = createHash("sha256")
		.update(JSON.stringify([model, system, question]))
		.digest("hex");
	const file = `eval/cache/${key.slice(0, 24)}.json`;
	const outcome: Awaited<ReturnType<typeof ask>> = existsSync(file)
		? JSON.parse(readFileSync(file, "utf8"))
		: await ask(question);
	writeFileSync(file, JSON.stringify(outcome));
	const marks = score(expect, outcome.calls);
	details.push({ id, question, ...marks, ...outcome });
	console.log(
		id,
		marks.tool ? "tool ok" : "TOOL WRONG",
		marks.inputs ? "inputs ok" : "INPUTS WRONG",
	);
}
await client.close();

const report = {
	model,
	round,
	measured_at: new Date().toISOString(),
	questions: details.length,
	right_tool: details.filter((item) => item.tool).length,
	right_inputs: details.filter((item) => item.inputs).length,
	details,
};
const name = model.replaceAll(/[^a-z0-9.]+/gi, "-");
writeFileSync(`results/eval-${round}-${name}.json`, `${JSON.stringify(report, null, 2)}\n`);
console.log(
	model,
	"round",
	round,
	"tool",
	report.right_tool,
	"inputs",
	report.right_inputs,
	"of",
	details.length,
);
