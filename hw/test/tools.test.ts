import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMemorySlots, runTool, tools } from '../src/tools.ts';

const dmi = `Physical Memory Array
\tUse: System Memory
\tMaximum Capacity: 64 GB
\tNumber Of Devices: 2

Memory Device
\tSize: 16 GB
\tForm Factor: SODIMM
\tLocator: DIMM A
\tType: DDR4
\tSpeed: 3200 MT/s
\tVolatile Size: 16 GB
\tCache Size: None

Memory Device
\tSize: No Module Installed
\tLocator: DIMM B
`;

test('counts slots without being fooled by other "Size" fields', () => {
  const m = parseMemorySlots(dmi);
  assert.deepEqual([m.totalSlots, m.usedSlots, m.freeSlots, m.boardReportedMaximum], [2, 1, 1, '64 GB']);
  assert.equal(m.modules[0].formFactor, 'SODIMM');
});
test('rejects unknown tool names without running anything', async () => {
  const result = await runTool('dmidecode; rm -rf /', async () => assert.fail('must not run'));
  assert.match(result.error as string, /Unknown tool/);
});
test('reports missing permission instead of guessing', async () => {
  const result = await runTool('memory_slots', async () => { throw new Error('sudo: a password is required'); });
  assert.match(result.error as string, /root/);
});
test('reports a missing command', async () => {
  const result = await runTool('pci_devices', async () => { throw Object.assign(new Error('spawn'), { code: 'ENOENT' }); });
  assert.match(result.error as string, /not installed/);
});
test('tells NVMe from other disks', async () => {
  const out = JSON.stringify({ blockdevices: [{ name: 'nvme0n1', model: 'X', size: 512e9, rota: false, tran: 'nvme', type: 'disk' }, { name: 'loop0', type: 'loop' }] });
  const result = await runTool('storage', async () => out);
  assert.deepEqual(result.disks, [{ name: 'nvme0n1', model: 'X', sizeGB: 512, rotational: false, transport: 'nvme' }]);
});
test('uses only fixed commands', () => {
  for (const t of Object.values(tools)) assert.ok(t.command.every((part) => !/[;&|$`]/.test(part)));
});
test('ignores compressed-RAM and empty devices', async () => {
  const out = JSON.stringify({ blockdevices: [{ name: 'zram0', size: 4e9, type: 'disk' }, { name: 'vdb', size: 0, type: 'disk' }] });
  assert.deepEqual((await runTool('storage', async () => out)).disks, []);
});
