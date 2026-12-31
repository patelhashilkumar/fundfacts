import { expect, test } from "vitest";
import funds from "../public/funds.json";
import tall from "../public/scene/tall-lines.json";
import wide from "../public/scene/wide-lines.json";

const mean = (list: Array<number>) => list.reduce((sum, one) => sum + one, 0) / list.length;

/** The mountains are pictures. If the prices change and the pictures do not, the page would show a wrong price. */
for (const [name, ridges] of Object.entries({ wide, tall })) {
	test(`the ${name} ridges still follow the prices in funds.json`, () => {
		expect(ridges.length).toBe(4);
		for (const { code, at } of ridges) {
			const nav = funds.find((fund) => fund.code === code)?.nav ?? [];
			expect(nav.length).toBe(60);
			expect(at.length).toBe(60);
			const heights = at.map(([, y]) => -(y ?? 0));
			const [a, b] = [mean(nav), mean(heights)];
			let [both, one, two] = [0, 0, 0];
			for (const [i, price] of nav.entries()) {
				const [x, y] = [price - a, (heights[i] ?? 0) - b];
				both += x * y;
				one += x * x;
				two += y * y;
			}
			expect(both / Math.sqrt(one * two)).toBeGreaterThan(0.99);
		}
	});
}
