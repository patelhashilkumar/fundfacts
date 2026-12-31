export const rupees = (value) => `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Every answer is shown as text and never as HTML. */
export function make(tag, text, name) {
	const element = document.createElement(tag);
	if (text !== undefined) element.textContent = text;
	if (name) element.className = name;
	return element;
}
