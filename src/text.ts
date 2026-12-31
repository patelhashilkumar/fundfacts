/** All wording that assistants and people see. */
import type { CallToolResult } from "@modelcontextprotocol/server";
import { resetText } from "./limits.ts";
import type { Fund } from "./queries.ts";
import type { NavPoint, ReturnResult } from "./returns.ts";

export const PAGE = "https://fundfacts.your-people.workers.dev";
export const NOTICE =
	"Past returns do not predict future returns. Facts only, not investment advice. NAV data via mfnav.in.";

export const INSTRUCTIONS = `FundFacts gives daily NAVs and past returns for Indian mutual funds. It gives facts, never advice.
- Every other tool needs a fund code. Get it from search_funds first; never guess a code.
- If the user already said which plan and option they want, such as 'direct growth', pick that match and go straight on to the next tool. Ask only when what they said still fits more than one fund.
- Do not repeat a search that already returned funds. Use the codes it gave.
- Returns only work for growth plans. If a user names an IDCW (dividend) plan, offer the growth plan.
- Always tell the user the dates that were really used, and any notes in the result.
- If asked which fund to buy, or which is best, do not recommend, rank or predict. Offer to show facts about funds the user names.`;

/** Goes to the chart only, so the assistant does not have to read hundreds of numbers. */
export type ChartSeries = { code: number; name: string; points: Array<NavPoint> };

export function toolError(text: string): CallToolResult {
	return { isError: true, content: [{ type: "text", text }] };
}

export function toolResult(
	data: object,
	text: string,
	dataDate: string,
	meta?: { series: Array<ChartSeries> },
): CallToolResult {
	return {
		content: [{ type: "text", text: `${text}\n\nData date: ${dataDate}. ${NOTICE}` }],
		structuredContent: { ...data, dataDate, notice: NOTICE },
		...(meta && { _meta: meta }),
	};
}

export const limitReached = (now: Date) =>
	`FundFacts has reached its free daily limit. It ${resetText(now)}. There is a saved example at ${PAGE}/#example`;

export const unknownCode = (code: number) =>
	`No fund has code ${code}. Use search_funds to find the right code.`;

export const describeFund = (fund: Fund) =>
	`${fund.code}: ${fund.name} (${fund.category}; ${fund.option} option)${fund.active ? "" : " [inactive]"}`;

export function searchText(query: string, funds: Array<Fund>, more: boolean): string {
	if (funds.length === 0) {
		return `No fund matches '${query}'. Try fewer words, or just the fund house name, such as 'HDFC' or 'SBI'.`;
	}
	const list = funds.map((fund) => `- ${describeFund(fund)}`).join("\n");
	if (more) {
		return `More than ${funds.length} funds match '${query}'. These are the first ${funds.length}. If the user already said which plan and option, use that one. Otherwise ask, or search with more words.\n${list}`;
	}
	if (funds.length === 1) {
		return `1 fund matches '${query}'.\n${list}`;
	}
	return `${funds.length} funds match '${query}'. If the user already said which plan and option, use that code now. Otherwise ask the user which one.\n${list}`;
}

export const closedNote = (navDate: string) =>
	`This fund's last NAV is from ${navDate}. It may have merged or closed.`;

export function returnText(result: ReturnResult): string {
	const { change, cagr, usedDates, startNav, endNav } = result;
	const yearly =
		cagr === null ? "no yearly figure, because the period is under one year" : `${cagr}% a year`;
	return `${change}% in total, ${yearly} (NAV ₹${startNav} on ${usedDates.from} to ₹${endNav} on ${usedDates.to})`;
}
