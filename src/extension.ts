import * as vscode from 'vscode';
import { decodeSelection } from './base64.ts';
import { decodeAt } from './decode.ts';
import type { Context, Decoded, Kind } from './types.ts';

const MAX_LINES = 40;
const MAX_CHARS = 4000;
const MAX_REMEMBERED = 20;

/** Values behind the copy links of recent hovers. They stay out of the link, which has a size limit. */
const copyable = new Map<number, string>();
let nextId = 0;

function remember(text: string): number {
  copyable.set(++nextId, text);
  copyable.delete(nextId - MAX_REMEMBERED);
  return nextId;
}

function resolveZone(zone: string): string {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zone === 'local') return local;
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

function shorten(text: string): string {
  const lines = text.split('\n');
  let result = lines.slice(0, MAX_LINES).join('\n');
  if (result.length > MAX_CHARS) result = result.slice(0, MAX_CHARS);
  return result.length < text.length ? `${result}\n…` : result;
}

/** Like MarkdownString.appendText, which also makes spaces non-breaking so that long lines cannot wrap. */
function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-!|<>~$&]/g, (char) => `&#${char.charCodeAt(0)};`);
}

function render(decoded: Decoded): vscode.MarkdownString[] {
  // Decoded text comes from the file, so this part is never trusted to run commands.
  const body = new vscode.MarkdownString();
  body.appendMarkdown(`**${escapeMarkdown(decoded.title)}**\n\n`);
  for (const [label, value] of decoded.rows) body.appendMarkdown(`${label}: ${escapeMarkdown(value)}  \n`);
  for (const section of decoded.sections) {
    if (section.label) body.appendMarkdown(`\n\n${section.label}\n`);
    body.appendCodeblock(shorten(section.text), section.language);
  }
  for (const note of decoded.notes) body.appendMarkdown(`\n\n*${escapeMarkdown(note)}*`);

  const args = encodeURIComponent(JSON.stringify([remember(decoded.copy.text)]));
  const actions = new vscode.MarkdownString(`[$(copy) ${decoded.copy.label}](command:hoverDecoder.copy?${args})`, true);
  actions.isTrusted = { enabledCommands: ['hoverDecoder.copy'] };
  return [body, actions];
}

function provideHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
  const config = vscode.workspace.getConfiguration('hoverDecoder', document);
  const isEnabled = (kind: Kind) => config.get(`${kind}.enabled`, true);
  const context: Context = { now: new Date(), cronZone: resolveZone(config.get('cron.timezone', 'UTC')) };

  const line = document.lineAt(position.line).text;
  const decoded = decodeAt(line, position.character, context, isEnabled);
  if (decoded) {
    const range = new vscode.Range(position.line, decoded.start, position.line, decoded.end);
    return new vscode.Hover(render(decoded), range);
  }

  const editor = vscode.window.visibleTextEditors.find((candidate) => candidate.document === document);
  const selection = editor?.selections.find((candidate) => !candidate.isEmpty && candidate.contains(position));
  const selected = selection && isEnabled('base64') ? decodeSelection(document.getText(selection)) : undefined;
  return selected && new vscode.Hover(render(selected), selection);
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.languages.registerHoverProvider('*', { provideHover }),
    vscode.commands.registerCommand('hoverDecoder.copy', async (id: number) => {
      const text = copyable.get(id);
      if (text === undefined) return;
      await vscode.env.clipboard.writeText(text);
      vscode.window.setStatusBarMessage('$(check) Copied', 2000);
    }),
  );
}
