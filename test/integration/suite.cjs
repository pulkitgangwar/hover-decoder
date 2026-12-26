const assert = require('node:assert/strict');
const vscode = require('vscode');

exports.run = async () => {
  const id = `${require('../../package.json').publisher}.hover-decoder`;
  await vscode.extensions.getExtension(id).activate();

  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const lines = [
    'created: 1700000000',
    "cron: '*/5 * * * *'",
    `token: ${encode({ alg: 'HS256' })}.${encode({ sub: 'user_1', exp: 1700000000 })}.c2ln`,
    'secret: aGVsbG8gd29ybGQ=',
    'short: Zm9vYmFy',
    'plain: nothing to see',
    `fence: ${Buffer.from('```\n[x](command:hoverDecoder.copy?1)').toString('base64')}`,
  ];
  const document = await vscode.workspace.openTextDocument({ content: lines.join('\n'), language: 'yaml' });
  const editor = await vscode.window.showTextDocument(document);

  const hover = async (line) => {
    const position = new vscode.Position(line, lines[line].indexOf(':') + 6);
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', document.uri, position);
    return hovers.flatMap((h) => h.contents).filter((c) => /hoverDecoder|Unix|Every|JWT|Base64/.test(c.value));
  };

  assert.match((await hover(0))[0].value, /Unix timestamp/);
  assert.match((await hover(1))[0].value, /Every 5 minutes/);
  assert.match((await hover(2))[0].value, /JWT[^]*expired[^]*user_1/);
  assert.match((await hover(3))[0].value, /hello world/);
  assert.equal((await hover(5)).length, 0);

  // Decoded text must not break out of its code block or become a trusted link.
  const [body, actions] = await hover(6);
  assert.match(body.value, /````/);
  assert.ok(!body.isTrusted);
  assert.deepEqual(actions.isTrusted?.enabledCommands ?? ['hoverDecoder.copy'], ['hoverDecoder.copy']);

  assert.equal((await hover(4)).length, 0, 'short text needs a selection');
  editor.selection = new vscode.Selection(4, 7, 4, 15);
  assert.match((await hover(4))[0].value, /foobar/);

  const before = await vscode.env.clipboard.readText();
  try {
    const link = (await hover(3))[1].value;
    const args = JSON.parse(decodeURIComponent(/copy\?([^)]+)\)/.exec(link)[1]));
    await vscode.commands.executeCommand('hoverDecoder.copy', ...args);
    assert.equal(await vscode.env.clipboard.readText(), 'hello world');
  } finally {
    await vscode.env.clipboard.writeText(before);
  }

  await vscode.workspace.getConfiguration('hoverDecoder').update('timestamp.enabled', false, true);
  assert.equal((await hover(0)).length, 0, 'setting turns a decoder off');
  console.log('integration suite passed');
};
