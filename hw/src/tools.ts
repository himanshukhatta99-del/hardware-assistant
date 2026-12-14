import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export type Result = Record<string, unknown>;
export type Run = (command: string[]) => Promise<string>;

// execFile starts the program directly, with no shell.
const exec: Run = async ([file, ...args]) =>
  (await promisify(execFile)(file, args, { timeout: 5000, env: { ...process.env, LC_ALL: 'C' } })).stdout;

export function parseMemorySlots(text: string) {
  const blocks = text.split(/\n\s*\n/);
  const field = (block: string, name: string) => block.match(new RegExp(`^\\t${name}: (.+)$`, 'm'))?.[1] ?? null;
  const slots = blocks.filter((b) => /^Memory Device$/m.test(b));
  const modules = slots.filter((b) => /^\tSize: \d/m.test(b)).map((b) => ({
    slot: field(b, 'Locator'), size: field(b, 'Size'), type: field(b, 'Type'), speed: field(b, 'Speed'), formFactor: field(b, 'Form Factor'),
  }));
  const array = blocks.find((b) => /Use: System Memory/.test(b));
  if (!array || !slots.length) throw new Error('No memory slot data in the firmware tables');
  return {
    boardReportedMaximum: field(array, 'Maximum Capacity'), totalSlots: slots.length,
    usedSlots: modules.length, freeSlots: slots.length - modules.length, modules,
    caveat: 'Firmware values can be wrong, and soldered memory may be listed as a slot. Confirm with the laptop manual.',
  };
}

type Tool = { description: string; command: string[]; parse: (out: string) => Result };
export const tools: Record<string, Tool> = {
  cpu: {
    description: 'Processor model, cores, threads, architecture', command: ['lscpu', '-J'],
    parse: (out) => Object.fromEntries(JSON.parse(out).lscpu.map((r: { field: string; data: string }) => [r.field.replace(/:$/, ''), r.data])
      .filter(([k]: string[]) => /^(Architecture|Model name|CPU\(s\)|Core\(s\) per socket|Thread\(s\) per core|Socket\(s\))$/.test(k))),
  },
  memory: {
    description: 'Total and available RAM as seen by the operating system', command: ['cat', '/proc/meminfo'],
    parse: (out) => {
      const gib = (key: string) => {
        const kb = out.match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'))?.[1];
        return kb ? Math.round((Number(kb) / 1048576) * 10) / 10 : null;
      };
      return { usableGiB: gib('MemTotal'), availableGiB: gib('MemAvailable'), note: 'Usable RAM is slightly below installed RAM.' };
    },
  },
  memory_slots: {
    description: 'RAM slots, installed modules, maximum supported RAM and upgradability (needs root)',
    command: ['sudo', '-n', '/usr/sbin/dmidecode', '-t', 'memory'], parse: parseMemorySlots,
  },
  storage: {
    description: 'Disks, sizes, and whether an SSD is NVMe', command: ['lsblk', '-J', '-b', '-d', '-o', 'NAME,MODEL,SIZE,ROTA,TRAN,TYPE'],
    parse: (out) => ({
      disks: JSON.parse(out).blockdevices.filter((d: any) => d.type === 'disk' && d.size > 0 && !d.name.startsWith('zram'))
        .map((d: any) => ({ name: d.name, model: d.model, sizeGB: Math.round(d.size / 1e9), rotational: d.rota, transport: d.tran })),
    }),
  },
  pci_devices: {
    description: 'GPU, network, Wi-Fi and audio hardware', command: ['lspci', '-mm'],
    parse: (out) => ({
      devices: out.split('\n').map((line) => [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]))
        .filter(([kind]) => /VGA|3D|Display|Network|Ethernet|Audio/.test(kind ?? ''))
        .map(([kind, vendor, model]) => ({ kind, vendor, model })),
    }),
  },
};

export async function runTool(name: string, run: Run = exec): Promise<Result> {
  if (!Object.hasOwn(tools, name)) return { error: `Unknown tool: ${name}` };
  const { command, parse } = tools[name];
  try {
    return parse(await run(command));
  } catch (err: any) {
    if (err.code === 'ENOENT') return { error: `${command[0]} is not installed` };
    if (/password is required|not allowed|Permission denied/i.test(`${err.message} ${err.stderr}`)) return { error: 'This needs root permission. See the README.' };
    return { error: `Data unavailable: ${err.message.split('\n')[0]}` };
  }
}
