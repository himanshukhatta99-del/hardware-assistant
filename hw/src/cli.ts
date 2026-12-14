import { createInterface } from 'node:readline/promises';
import { createAgent, toolSchemas, type Chat } from './agent.ts';
import { runTool, tools } from './tools.ts';

if (process.argv.includes('--facts')) {
  // Raw tool output with no model, to verify parsing on a new machine.
  for (const name of Object.keys(tools)) console.log(name, JSON.stringify(await runTool(name), null, 2));
  process.exit(0);
}
const model = process.env.MODEL ?? 'qwen2.5:7b';
// Local address only, so hardware details stay on this machine.
const chat: Chat = async (messages) => {
  const res = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST', signal: AbortSignal.timeout(120_000),
    body: JSON.stringify({ model, messages, tools: toolSchemas, stream: false, options: { temperature: 0 } }),
  });
  if (!res.ok) throw new Error(`Ollama returned ${res.status}: ${await res.text()}`);
  return (await res.json()).message;
};
const agent = createAgent(chat, runTool);
const input = createInterface({ input: process.stdin, output: process.stdout });
input.on('close', () => process.exit(0));
console.log(`Ask about this laptop's hardware (model: ${model}). Type "exit" to quit.`);
for (;;) {
  const question = (await input.question('> ')).trim();
  if (question === 'exit') break;
  if (!question) continue;
  try { console.log(await agent.ask(question)); }
  catch (err) { console.log(`Could not reach the local model. Is Ollama running? (${(err as Error).message})`); }
}
input.close();
