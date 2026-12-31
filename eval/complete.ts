/**
 * The only function that talks to a model. Set MODEL_URL, MODEL_NAME and, if needed, MODEL_KEY in .env.
 * Works with any OpenAI-style address: Ollama (the default, free and local), Groq or Gemini.
 */
export type Message = { role: "system" | "user" | "assistant"; content: string };

export const model = process.env.MODEL_NAME ?? "qwen3.5:latest";
const url = process.env.MODEL_URL ?? "http://localhost:11434/v1";

export async function complete(messages: Array<Message>, schema?: object): Promise<unknown> {
	const response = await fetch(`${url}/chat/completions`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(process.env.MODEL_KEY && { authorization: `Bearer ${process.env.MODEL_KEY}` }),
		},
		body: JSON.stringify({
			model,
			messages,
			temperature: 0,
			seed: 1,
			max_tokens: 400,
			reasoning_effort: "none",
			...(schema && {
				response_format: { type: "json_schema", json_schema: { name: "step", schema } },
			}),
		}),
	});
	if (!response.ok) {
		throw new Error(`The model answered HTTP ${response.status}`);
	}
	const data: any = await response.json();
	const text: string = data.choices[0].message.content;
	return schema ? JSON.parse(text) : text;
}
