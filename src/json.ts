/** Parses text as a JSON object or array. Other JSON values are not worth formatting. */
export function parseJson(text: string): Record<string, unknown> | undefined {
  if (!/^\s*[[{]/.test(text)) return undefined;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/**
 * Indents valid JSON without parsing it into values. JSON.stringify(JSON.parse(text)) would
 * silently round large integers such as numeric IDs.
 */
export function formatJson(text: string): string {
  const tokens = text.match(/"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g) ?? [];
  let depth = 0;
  let output = '';
  const newline = () => `\n${'  '.repeat(depth)}`;
  tokens.forEach((token, i) => {
    if (token === '{' || token === '[') {
      depth++;
      const isEmpty = tokens[i + 1] === '}' || tokens[i + 1] === ']';
      output += isEmpty ? token : token + newline();
    } else if (token === '}' || token === ']') {
      depth--;
      const isEmpty = tokens[i - 1] === '{' || tokens[i - 1] === '[';
      output += isEmpty ? token : newline() + token;
    } else if (token === ',') output += token + newline();
    else if (token === ':') output += ': ';
    else output += token;
  });
  return output;
}
