import colors from '../lessons/colors.json';

type Entry = {
  title: string;
  definition: string;
  example?: string;
  aliases?: string;
  color?: keyof typeof colors;
};

const vocabulary = {
  alu: { title: 'ALU', definition: 'The arithmetic logic unit inside a CPU core that evaluates arithmetic and logic instructions like addition and multiplication.', example: '(14 * 3) + 6' },
  api: { title: 'API', definition: 'An application programming interface is the formal typed contract for crossing a boundary between your code and an external system (Database, GPU Bus, or a remote peer node).', example: 'requestPort({ target: "database", protocol: 2, voltage: 6 })' },
  argument: { title: 'Argument', definition: 'The concrete value passed into a function call. In calibrate(7), the argument is 7.', example: 'calibrate(7)', color: 'argument' },
  array: { title: 'Array', definition: 'An ordered sequence of values stored contiguously in memory. Useful for loops on CPU or uniform batches dispatched across the GPU Bus.', example: 'const readings = [2, 5, 1, 8];' },
  batch: { title: 'Batch', definition: 'A collection of independent data items dispatched together over the GPU PCIe Bus to parallel SIMD lanes.', example: 'gpu.map(readings, kernel)', color: 'parallel' },
  boolean: { title: 'Boolean', definition: 'A type with exactly two values: true and false. Used for contract validation and branching logic.', example: 'req.voltage >= 1 && req.voltage <= 12', color: 'type' },
  boundary: { title: 'Boundary', definition: 'The separation between your local process RAM and an external system (Database, GPU VRAM, or another network node). Crossing a boundary requires an API contract and costs bus cycles or network latency.', aliases: 'memory boundary hardware boundary' },
  bun: { title: 'Bun', definition: 'The local TypeScript runtime executing your Node 0 code directly on your machine.', example: 'bun run src/cpu.ts' },
  bus: { title: 'System Bus', definition: 'The three-channel hardware ring (Address, Data, Control) encircling the 4-core CPU die. It carries typed bit-frames between CPU cores, the encircling RAM ring, Storage Bus, GPU Bus, and network interfaces.', aliases: 'memory bus interconnect address data control' },
  'bus-frame': { title: 'Bus frame', definition: 'A typed message sent across the System Bus carrying an address, control operation (READ or WRITE), and optional 64-bit numeric payload.', example: 'busTransfer({ address: 0, op: "WRITE", data: 48 })' },
  call: { title: 'Function call', definition: 'Invoking a function pushes a stack frame over the System Bus into RAM, runs its instructions on the CPU, and returns the output to the caller.', example: 'amplify(7)', color: 'function' },
  'call-stack': { title: 'Call stack', definition: 'A region of volatile RAM tracking active function calls, their parameters, and local variables. Frames are pushed on call and popped on return.', aliases: 'stack frame' },
  const: { title: 'const', definition: 'A TypeScript declaration that allocates a named slot in the encircling RAM ring whose binding cannot be reassigned.', example: 'const baseSignal: number = 12 * 4;' },
  contract: { title: 'Contract', definition: 'A mathematical specification of a boundary or function: allowed input domain, preconditions, guaranteed output codomain, and rejection behavior on invalid inputs.', aliases: 'interface precondition invariant' },
  core: { title: 'CPU core', definition: 'An independent execution unit on the center CPU die. Node 0 has 4 cores total (3 cycles each): Core 0 boots first, and waking Cores 1–3 expands your budget from 3 to 12 CPU cycles.', aliases: 'quad core multi core' },
  cpu: { title: 'CPU', definition: 'The central processing unit at the center of each compute node. Optimized for sequential execution, branching control flow, state transitions, and I/O orchestration.', aliases: 'processor die' },
  cycle: { title: 'CPU cycle', definition: 'One tick of the CPU clock budget. Each active core supplies 3 cycles: 1 core = 3 cycles at boot; 4 unlocked cores = 12 cycles per run or RTS wave.', example: 'cpu.compute(() => balance + delta)', color: 'serial' },
  database: { title: 'Database', definition: 'A durable storage engine across the Storage Bus API boundary that keeps structured state alive across process restarts—unlike volatile RAM.', aliases: 'db persistent storage disk' },
  'dispatch-overhead': { title: 'Dispatch overhead', definition: 'The fixed CPU and PCIe GPU Bus cost required to copy data from RAM to GPU VRAM and launch a kernel (2 CPU cycles on Node 0). Makes tiny jobs less efficient on GPU than CPU.', aliases: 'pcie transfer overhead launch cost' },
  distributed: { title: 'Distributed systems', definition: 'Coordinating multiple scattered compute nodes and shared infrastructure (API Gateways, Message Queues, Replicated Database Clusters) across a network to scale beyond one machine.', aliases: 'networking cluster gateway queue replica' },
  domain: { title: 'Domain & codomain', definition: 'In mathematics, the domain is the set of allowed inputs to a function or contract, and the codomain is the set of possible outputs.', example: 'f: number -> number', color: 'type' },
  export: { title: 'export', definition: 'A TypeScript keyword exposing a variable or function from a module so harnesses, callers, or other nodes can import and verify it.', example: 'export function calibrate(raw: number): number { ... }' },
  function: { title: 'Function', definition: 'In mathematics, a rule assigning exactly one output to each allowed input. In TypeScript, a reusable instruction block invoked on the call stack.', example: 'f(x) = 2x + 4', color: 'function' },
  gpu: { title: 'GPU', definition: 'A graphics processing unit built with many parallel SIMD lanes behind a dedicated PCIe GPU Bus. Excels at uniform pure math over large arrays, but cannot run I/O or sequential dependency chains.', aliases: 'graphics processor simd accelerator', color: 'parallel' },
  'gpu-bus': { title: 'GPU Bus (PCIe)', definition: 'The dedicated high-bandwidth peripheral bus linking Node 0’s System Bus to the GPU’s separate VRAM. Transferring a batch across it costs a flat 2 CPU dispatch cycles.', aliases: 'pcie bus bridge vram link', color: 'parallel' },
  import: { title: 'import', definition: 'A TypeScript keyword bringing typed contracts or functions from another module into the current file.', example: 'import { cpu, db, gpu } from "./system.ts";' },
  input: { title: 'Input', definition: 'The value supplied to a function or contract. In f(7), the input is 7.', color: 'input' },
  kernel: { title: 'GPU kernel', definition: 'A pure, stateless function executed simultaneously across many GPU lanes on independent array elements. Cannot perform Database I/O or depend on prior elements.', example: 'gpu.map(readings, x => x * 2 + 1)', color: 'parallel' },
  key: { title: 'Key', definition: 'A unique string identifier used to persist and look up a record in the Database.', example: 'db.get("boot-count")' },
  lane: { title: 'SIMD lane', definition: 'One parallel execution path inside a GPU. Node 0’s GPU runs 4 lanes in lockstep per wave.', color: 'parallel' },
  let: { title: 'let', definition: 'A TypeScript declaration allocating a mutable binding in RAM whose value can be updated during execution (and clears on exit).', example: 'let balance = initial;' },
  number: { title: 'number', definition: 'The TypeScript type for 64-bit numeric values carried over the 64-bit Data Bus and stored in RAM.', example: 'const baseSignal: number = 48;', color: 'type' },
  output: { title: 'Output', definition: 'The result produced by a function, expression, or hardware call.', color: 'output' },
  parallel: { title: 'Parallel compute', definition: 'Executing the same independent operation across multiple data items simultaneously—such as 4 GPU SIMD lanes finishing 16 readings in 4 waves.', color: 'parallel' },
  parameter: { title: 'Parameter', definition: 'A named input declared by a function that receives an argument on each call.', example: 'function calibrate(raw: number): number', color: 'input' },
  persistence: { title: 'Persistence', definition: 'Storing data so it survives after a process terminates and volatile RAM is wiped—handled by writing across the Database Storage Bus.', aliases: 'durable storage' },
  'pure-function': { title: 'Pure function', definition: 'A function whose output depends solely on its input with zero side effects or external mutable state—required for safe parallel GPU kernels.', example: '(sample: number) => sample * 2 + 1' },
  ram: { title: 'RAM', definition: 'Random-access memory encircling the CPU and System Bus: fast, local working storage allocated by TypeScript variables and call-stack frames. Volatile—everything clears when the process exits.', aliases: 'memory volatile ring' },
  return: { title: 'return', definition: 'Ends the current function call, pops its stack frame from RAM, and hands the computed value back to the caller.', example: 'return raw * 2 + 4;', color: 'output' },
  'return-value': { title: 'Return value', definition: 'The output sent back by a function call to its caller.', example: 'const total = applyLedger(100, deltas);', color: 'output' },
  scheduler: { title: 'Workload scheduler', definition: 'Control logic on the CPU that inspects each incoming job and routes it to CPU, CPU+DB, or GPU Bus→GPU based on suitability and cycle budgets.', aliases: 'router dispatcher' },
  serial: { title: 'Serial / sequential work', definition: 'Work where each step runs one after another—especially dependency chains where step i requires the result of step i - 1.', aliases: 'sequential dependency', color: 'serial' },
  state: { title: 'State', definition: 'Data that changes over time as a system operates. Ephemeral state lives in RAM; durable state must be persisted in a Database.', aliases: 'persistent state' },
  string: { title: 'String', definition: 'A text value written in quotes, used for identifiers, Database keys, and discriminated workload kinds.', example: '"boot-count"', color: 'type' },
  suitability: { title: 'Workload suitability', definition: 'Matching a job’s shape to the right hardware: small, sequential, or I/O jobs belong on CPU; large uniform independent pure batches belong across the GPU Bus on the GPU.', aliases: 'gpu suitability' },
  terminal: { title: 'Terminal', definition: 'The command shell used to inspect files, open Vim, run Bun, and control the live RTS loop.', aliases: 'shell cli', example: 'bun run src/cpu.ts' },
  type: { title: 'Type', definition: 'A static description of allowed values and bit layouts. TypeScript checks types before runtime to catch broken bus and API contracts early.', example: 'raw: number', color: 'type' },
  typescript: { title: 'TypeScript', definition: 'JavaScript with a static type system—turning bus frames, function signatures, and hardware APIs into checked contracts.', aliases: 'ts' },
  variable: { title: 'Variable', definition: 'A named binding (const or let) that writes a typed value across the System Bus into the encircling RAM ring so the CPU can reuse it.', example: 'const baseSignal: number = 12 * 4;' },
  vim: { title: 'Vim', definition: 'A modal keyboard editor. Press i for Insert mode, Esc or Ctrl+[ for Normal mode, Ctrl+r to redo, and :wq or :x to save and exit.', aliases: 'editor normal insert', example: 'vim src/cpu.ts' },
  volatile: { title: 'Volatility', definition: 'The property of RAM where all stored bindings disappear automatically when the running process exits or restarts.' },
  workload: { title: 'Workload', definition: 'A unit of computation entering Node 0—categorized by shape (small, sequential, io, or parallel-batch) to guide CPU vs. GPU Bus routing.' },
} satisfies Record<string, Entry>;

export type TermId = keyof typeof vocabulary;

export function getTerm(id: TermId): Entry {
  return vocabulary[id];
}

export function getTermColor(entry: Entry) {
  return entry.color ? colors[entry.color] : undefined;
}

const entries: Entry[] = Object.values(vocabulary).sort((a, b) => a.title.localeCompare(b.title));

export function searchVocabulary(query: string) {
  const normalized = query.toLowerCase().trim();
  if (!normalized) return entries;

  const words = normalized.split(/\s+/);
  const exact = entries.find(entry => entry.title.toLowerCase() === normalized);
  const matches = entries.filter(entry => {
    const text = `${entry.title} ${entry.aliases ?? ''} ${entry.definition} ${entry.example ?? ''}`.toLowerCase();
    return entry !== exact && words.every(word => text.includes(word));
  });
  return exact ? [exact, ...matches] : matches;
}
