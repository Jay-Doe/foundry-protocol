export const START_MENU_STORAGE_KEY = 'foundry_protocol.started.v1';

export type LanguageId = 'typescript' | 'python' | 'csharp' | 'rust';

export type LanguageTrack = {
  id: LanguageId;
  badge: string;
  name: string;
  status: 'available' | 'upcoming';
  tagline: string;
  summary: string;
  highlights: readonly string[];
  stageLabel: string;
};

export const languageTracks: readonly LanguageTrack[] = [
  {
    id: 'typescript',
    badge: 'TS',
    name: 'TypeScript',
    status: 'available',
    tagline: 'Modern web standard · Static type system · Runs locally with Bun',
    summary: 'Start from 1 of 4 CPU cores on Node 0—unlock all 4 cores, the encircling System Bus, encircling RAM, functions, API boundaries, Database, GPU Bus & GPU, and expand across scattered network nodes.',
    highlights: [
      'Brief history from JS (1995) to TypeScript (2012)',
      'Static types act as checked bus, hardware & API contracts',
      'Runs directly on your PC in the desktop app via Bun',
    ],
    stageLabel: 'Stage 1 · 10 gates',
  },
  {
    id: 'python',
    badge: 'PY',
    name: 'Python',
    status: 'upcoming',
    tagline: 'Scripting, data pipelines & local ML',
    summary: 'Reimplement foundry controllers and run local numerical and sensor-classification workloads on your own CPU and GPU.',
    highlights: [
      'Data analysis & local model training',
      'Clear, readable syntax',
    ],
    stageLabel: 'Stage 7 · Coming later',
  },
  {
    id: 'csharp',
    badge: 'C#',
    name: 'C#',
    status: 'upcoming',
    tagline: 'Strong typing, tooling & simulation systems',
    summary: 'Compare .NET compilation, static types, and structured services against the same Core Foundry mission contracts.',
    highlights: [
      'Enterprise & game-engine standard',
      'Strict compile-time contracts',
    ],
    stageLabel: 'Stage 7 · Coming later',
  },
  {
    id: 'rust',
    badge: 'RS',
    name: 'Rust',
    status: 'upcoming',
    tagline: 'Memory safety & native performance',
    summary: 'Profile throughput, ownership, and zero-cost abstractions directly on your hardware without garbage collection overhead.',
    highlights: [
      'Compile-time memory safety',
      'Native CPU benchmarking',
    ],
    stageLabel: 'Stage 7 · Coming later',
  },
];

export const whyTypeScriptHighlights = [
  {
    kicker: '1995 → 2012 → Today',
    title: 'Brief history',
    copy: 'JavaScript began in 1995 for web browsers and expanded everywhere. In 2012, Microsoft introduced TypeScript—led by Anders Hejlsberg—to add a static type system without breaking existing JS.',
  },
  {
    kicker: 'Modern web standard',
    title: 'One language across the stack',
    copy: 'One of the most widely used languages worldwide. Because TypeScript compiles cleanly to standard JavaScript, the same foundations transfer across UIs, backend servers, desktop apps, and CLIs.',
  },
  {
    kicker: 'Static type system',
    title: 'Catch bugs before runtime',
    copy: 'Declaring parameter and return types catches invalid values while you edit and gives your editor accurate autocomplete and safe refactoring.',
  },
  {
    kicker: 'Local PC + Bun',
    title: 'Gradual, practical & fast',
    copy: 'Every valid JavaScript file is a starting point, type inference avoids boilerplate, and Bun runs your TypeScript files directly on your own machine.',
  },
] as const;

export const whyTypeScriptTranscript = [
  'JavaScript started in 1995 as a quick scripting language for web browsers, and eventually grew to run almost everywhere. In 2012, Microsoft released TypeScript, created by Anders Hejlsberg, adding a real type system on top of JavaScript without breaking the web.',
  'Today, TypeScript is a modern web standard and one of the most widely used programming languages on earth. Because it compiles cleanly to standard JavaScript, the same skills carry across web interfaces, backend servers, desktop software, and developer tools.',
  'Its defining strength is static type checking. When you declare that a function expects a number and returns a number, TypeScript catches mistakes like passing text before your code ever runs, while giving your editor instant autocomplete and safe refactoring.',
  'TypeScript is also gradual and practical. Every valid JavaScript program is a valid starting point, type inference keeps everyday code clean, and strict guardrails scale smoothly from a ten-line script to a massive production codebase.',
  'In Foundry Protocol, you run TypeScript directly on your own machine with Bun. Master types, functions, and real developer tools here first, then carry those foundations into servers, containers, and new languages ahead.',
] as const;

export function shouldShowStartMenu(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage,
  completedCount = 0,
): boolean {
  if (completedCount > 0) return false;
  if (!storage) return true;
  try {
    return storage.getItem(START_MENU_STORAGE_KEY) !== 'typescript';
  } catch {
    return true;
  }
}

export function markCampaignStarted(
  language: LanguageId = 'typescript',
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage,
): void {
  if (!storage) return;
  try {
    storage.setItem(START_MENU_STORAGE_KEY, language);
  } catch {
    /* Campaign can still proceed in this session. */
  }
}
