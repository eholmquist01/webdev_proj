// Ingredients and instructions are saved as one line per item.
// Splits that text into its non-empty lines.
export const toLines = (text) =>
  (text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

export const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
