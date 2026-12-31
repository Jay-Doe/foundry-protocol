# foundry_protocol

A StarCraft-inspired RTS about building a computer, controlled from the keyboard and from your own TypeScript.

You start on an empty board with **one CPU die and one awake core**. Passing real engineering gates unlocks blueprints for the System Bus, RAM, Storage, GPUs, more CPU dies and an Optic Array. You place them on a grid and keep up with the jobs that arrive. Cores, RAM, GPUs and PCIe lanes are the economy: each is either free or busy.

See [docs/rts.md](docs/rts.md) for the rules and costs.

| Key | Action |
| --- | --- |
| `B`, then `B` `R` `D` `G` `C` `O` | Build bus, RAM, storage, GPU, CPU die or Optic Array |
| `1`–`8` | Start a waiting job on a core (hold `Shift` for a GPU) |
| `A` | Deploy or recall `src/commander.ts` |
| `X` | Demolish or cancel the selected structure |
| `I` | Show or hide the mission, lesson and tutorial (also the button at the top right) |
| `P` / `Esc` | Pause / back |

Keys go to the map unless you are typing. Press `Esc` in the terminal to return to them.

## Run as a Desktop App (Recommended — Native Vim)

Running in Electron gives Vim full native keyboard control (`Esc`, `Ctrl+[`, `Ctrl+R` redo, `Ctrl+W`, `Ctrl+D`/`Ctrl+U`, `Ctrl+F`/`Ctrl+B` without browser shortcuts intercepting them), runs your TypeScript directly on your local Bun runtime with no Docker required, and persists your workspace files to local disk.

```sh
bun install --frozen-lockfile
bun run desktop
```

For desktop development with DevTools (`Cmd+Alt+I` / `F12`) and `Cmd+Shift+R` reload:

```sh
bun run desktop:dev
```

You can also run the local server standalone on `http://127.0.0.1:3000`:

```sh
bun start
```

## Gameplay & Workflow

1. Select **TypeScript** in the Start Menu and watch the narrated **"Why TypeScript?"** Manim briefing, then enter **Node 0**.
2. Press `I` on the map for your mission, its lesson and the interface tutorial. Then open the first file with `vim src/cpu.ts` (or press **Shift+E**). Press `i` to insert, `Esc` or `Ctrl+[` for Normal mode, `Ctrl+r` to redo, and `:wq` (or `:x`) to save and return to the terminal.
3. Press **Shift+T** from Vim Normal mode to focus the terminal while keeping your draft open.
4. Run `bun run src/cpu.ts` to execute your code on the local Bun runtime and inspect live hardware telemetry.
5. Use `lesson`, `hint`, `docs [term]`, `missions`, and `mission next` from the terminal at any time.
6. Click the map and press `B` to build what you have unlocked.
7. Edit `src/commander.ts` and type `deploy` to let it run jobs and build for you. `recall` stops it, and `rts status` shows your resources.

In dev mode, `dev unlock` unlocks every blueprint.

## Verify

```sh
bun run check
bun run build
bun test
```

Optional Docker runner check (when `FOUNDRY_RUNNER=docker`):

```sh
TEST_DOCKER=1 bun test
```

See [docs/curriculum.md](docs/curriculum.md) for the full Stage 1–6 curriculum and [docs/technical-plan.md](docs/technical-plan.md) for architecture details.
