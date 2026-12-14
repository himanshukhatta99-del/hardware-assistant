import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAgent, type Message } from '../src/agent.ts';

const call = (name: string): Message => ({ role: 'assistant', content: '', tool_calls: [{ function: { name, arguments: {} } }] });
const say = (content: string): Message => ({ role: 'assistant', content });
const scripted = (...replies: Message[]) => async () => replies.shift()!;

test('runs the requested tool and keeps context for follow-ups', async () => {
  const ran: string[] = [];
  const agent = createAgent(scripted(call('memory'), say('16 GB'), say('As above')), async (n) => { ran.push(n); return { totalGB: 16 }; });
  assert.equal(await agent.ask('How much RAM?'), '16 GB\n(checked: memory)');
  assert.equal(await agent.ask('Say again?'), 'As above\n(from earlier checks)');
  assert.deepEqual(ran, ['memory']);
});
test('refuses an answer given without checking the machine', async () => {
  const agent = createAgent(scripted(say('You have 8 GB')), async () => ({}));
  assert.match(await agent.ask('How much RAM?'), /could not check/);
});
test('stops a model that keeps calling tools', async () => {
  const agent = createAgent(async () => call('cpu'), async () => ({}));
  assert.match(await agent.ask('CPU?'), /could not/);
});
