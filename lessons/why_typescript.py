import json
from pathlib import Path

from manimlib import (
    Arrow, Dot, FadeIn, FadeOut, LEFT, Line, RIGHT,
    RoundedRectangle, Scene, ShowCreation, Text, Transform, UP, VGroup,
)

LESSONS_DIR = Path(__file__).resolve().parent
COLORS = json.loads((LESSONS_DIR / "colors.json").read_text())
TIMINGS_PATH = LESSONS_DIR / "audio" / "timings.json"
TIMINGS = json.loads(TIMINGS_PATH.read_text()) if TIMINGS_PATH.exists() else {}

ACCENT = COLORS["function"]
INPUT = COLORS["input"]
GOLD = COLORS["argument"]
MINT = COLORS["output"]
TS_BLUE = COLORS["type"]
CORAL = "#ff8b94"
WHITE = "#EEEAF6"
MUTED = "#ACA7BE"
LINE = "#66597D"
PANEL = "#242234"
PANEL_DARK = "#1a1929"


def label(value, x, y, size, color=WHITE, font="sans-serif"):
    return Text(value, font=font, font_size=size).set_color(color).move_to([x, y, 0])


def box(x, y, width, height, color=LINE, fill=PANEL, radius=0.18, stroke_width=2):
    return RoundedRectangle(
        width=width,
        height=height,
        corner_radius=radius,
        stroke_color=color,
        stroke_width=stroke_width,
        fill_color=fill,
        fill_opacity=1,
    ).move_to([x, y, 0])


def beat_slot(scene_id: str, beat_id: str, default: float) -> float:
    return float(TIMINGS.get(scene_id, {}).get("beats", {}).get(beat_id, {}).get("slot", default))


def scene_edge(scene_id: str, key: str, default: float) -> float:
    return float(TIMINGS.get(scene_id, {}).get(key, default))


class WhyTypeScript(Scene):
    def wait_rest(self, slot: float, spent: float):
        remaining = max(0.05, slot - spent)
        self.wait(remaining)

    def make_header(self):
        divider = Line([-6.3, 3.12, 0], [6.3, 3.12, 0], stroke_color="#2a2938", stroke_width=2)
        tag = label("FOUNDRY_PROTOCOL  ·  WHY TYPESCRIPT", 0, 3.45, 22, ACCENT, font="monospace")
        tag.next_to(divider, UP, buff=0.18).align_to(divider, LEFT)
        dots = VGroup(*[
            Dot([i * 0.34, 0, 0], radius=0.075, color=LINE)
            for i in range(5)
        ]).next_to(divider, UP, buff=0.24).align_to(divider, RIGHT)
        return tag, dots, divider

    def activate_dot(self, dots, index):
        anims = []
        for i, dot in enumerate(dots):
            target_color = TS_BLUE if i == index else (MINT if i < index else LINE)
            anims.append(Transform(dot, dot.copy().set_color(target_color)))
        return anims

    def construct(self):
        lead_in = scene_edge("why-typescript", "lead_in", 0.4)
        tail_out = scene_edge("why-typescript", "tail_out", 0.8)

        tag, dots, divider = self.make_header()
        self.add(tag, dots, divider)
        self.wait(lead_in)

        # ── Beat 1: Brief History (1995 -> 2012 -> Today) ───────────────────
        slot1 = beat_slot("why-typescript", "history", 14.0)
        title1 = label("A Brief History of TypeScript", 0, 2.55, 42, WHITE)
        timeline = Line([-4.6, 0.35, 0], [4.6, 0.35, 0], stroke_color=LINE, stroke_width=3)

        def milestone(x, year, heading, sub1, sub2, color, fill):
            dot = Dot([x, 0.35, 0], radius=0.14, color=color)
            yr = label(year, x, 0.92, 30, color, font="monospace")
            card = box(x, -1.25, 3.65, 2.15, color=color, fill=fill)
            h = label(heading, x, -0.68, 28, WHITE)
            s1 = label(sub1, x, -1.25, 20, MUTED)
            s2 = label(sub2, x, -1.68, 20, MUTED)
            return VGroup(dot, yr, card, h, s1, s2)

        m1 = milestone(-4.4, "1995", "JavaScript", "Created for browsers", "Dynamic & flexible", GOLD, "#2b2520")
        m2 = milestone(0.0, "2012", "TypeScript", "Anders Hejlsberg", "Microsoft · Typed JS", TS_BLUE, "#1a2538")
        m3 = milestone(4.4, "TODAY", "Web Standard", "Browsers & servers", "Used worldwide", MINT, "#182d29")

        spent = 0.0
        self.play(FadeIn(title1), *self.activate_dot(dots, 0), run_time=0.45); spent += 0.45
        self.play(ShowCreation(timeline), FadeIn(m1), run_time=0.75); spent += 0.75
        w1 = max(0.8, slot1 * 0.38 - spent)
        self.wait(w1); spent += w1
        self.play(FadeIn(m2), run_time=0.75); spent += 0.75
        w2 = max(0.8, slot1 * 0.72 - spent)
        self.wait(w2); spent += w2
        self.play(FadeIn(m3), run_time=0.75); spent += 0.75
        self.wait_rest(slot1, spent + 0.45)
        beat1_group = VGroup(title1, timeline, m1, m2, m3)
        self.play(FadeOut(beat1_group), run_time=0.45)

        # ── Beat 2: Modern Web Standard & Ecosystem Ubiquity ────────────────
        slot2 = beat_slot("why-typescript", "standard", 13.5)
        title2 = label("One Language Across Modern Software", 0, 2.55, 40, WHITE)

        hub_box = box(0, 0.15, 2.7, 1.85, color=TS_BLUE, fill="#192842", radius=0.22, stroke_width=3)
        hub_ts = label("TS", 0, 0.42, 62, TS_BLUE, font="monospace")
        hub_sub = label("TypeScript", 0, -0.35, 22, WHITE)
        hub = VGroup(hub_box, hub_ts, hub_sub)

        def target_card(x, y, heading, detail, color):
            return VGroup(
                box(x, y, 3.35, 1.25, color=color, fill=PANEL),
                label(heading, x, y + 0.22, 24, color),
                label(detail, x, y - 0.24, 19, MUTED),
            )

        c_web = target_card(-4.45, 1.15, "Web & UI", "React · Browsers", ACCENT)
        c_srv = target_card(4.45, 1.15, "Servers & APIs", "Bun · Node · HTTP", MINT)
        c_dsk = target_card(-4.45, -0.85, "Desktop & Mobile", "Apps · Native Shells", INPUT)
        c_tls = target_card(4.45, -0.85, "Tooling & AI", "CLIs · SDKs · Agents", GOLD)

        arrows = VGroup(
            Arrow([-1.4, 0.52, 0], [-2.72, 1.02, 0], buff=0.06, stroke_width=3, color=ACCENT),
            Arrow([1.4, 0.52, 0], [2.72, 1.02, 0], buff=0.06, stroke_width=3, color=MINT),
            Arrow([-1.4, -0.22, 0], [-2.72, -0.72, 0], buff=0.06, stroke_width=3, color=INPUT),
            Arrow([1.4, -0.22, 0], [2.72, -0.72, 0], buff=0.06, stroke_width=3, color=GOLD),
        )
        pill = VGroup(
            box(0, -2.65, 9.6, 0.82, color=TS_BLUE, fill=PANEL_DARK, radius=0.14),
            label("Compiles to standard JavaScript  ·  Widely used worldwide", 0, -2.65, 22, WHITE),
        )

        spent = 0.0
        self.play(FadeIn(title2), FadeIn(hub), *self.activate_dot(dots, 1), run_time=0.6); spent += 0.6
        w1 = max(0.6, slot2 * 0.32 - spent)
        self.wait(w1); spent += w1
        self.play(
            ShowCreation(arrows[0]), FadeIn(c_web),
            ShowCreation(arrows[1]), FadeIn(c_srv),
            run_time=0.8,
        ); spent += 0.8
        w2 = max(0.6, slot2 * 0.58 - spent)
        self.wait(w2); spent += w2
        self.play(
            ShowCreation(arrows[2]), FadeIn(c_dsk),
            ShowCreation(arrows[3]), FadeIn(c_tls),
            run_time=0.8,
        ); spent += 0.8
        w3 = max(0.5, slot2 * 0.76 - spent)
        self.wait(w3); spent += w3
        self.play(FadeIn(pill), run_time=0.55); spent += 0.55
        self.wait_rest(slot2, spent + 0.45)
        beat2_group = VGroup(title2, hub, arrows, c_web, c_srv, c_dsk, c_tls, pill)
        self.play(FadeOut(beat2_group), run_time=0.45)

        # ── Beat 3: Static Type System — Catch Bugs Before Runtime ──────────
        slot3 = beat_slot("why-typescript", "types", 14.5)
        title3 = label("Catch Bugs Before Your Code Runs", 0, 2.55, 40, WHITE)

        code_box = box(0, 1.05, 11.4, 1.35, color=LINE, fill=PANEL_DARK)
        code_line = Text(
            "function double(input: number): number { return input * 2; }",
            font="monospace",
            font_size=26,
            t2c={
                "function": ACCENT,
                "double": ACCENT,
                "input": INPUT,
                "number": TS_BLUE,
                "return": MINT,
            },
        ).set_max_width(10.6).move_to([0, 1.05, 0])
        code_panel = VGroup(code_box, code_line)

        bad_card = VGroup(
            box(-3.05, -1.4, 5.3, 2.45, color=CORAL, fill="#2e1b22", stroke_width=2.5),
            label("CAUGHT AT EDIT TIME", -3.05, -0.58, 19, CORAL, font="monospace"),
            Text('double("3")', font="monospace", font_size=34, t2c={"double": ACCENT, '"3"': CORAL}).move_to([-3.05, -1.25, 0]),
            label("Type 'string' is not assignable to 'number'", -3.05, -2.02, 18, MUTED),
        )
        good_card = VGroup(
            box(3.05, -1.4, 5.3, 2.45, color=MINT, fill="#192d29", stroke_width=2.5),
            label("SAFE & AUTOCOMPLETED", 3.05, -0.58, 19, MINT, font="monospace"),
            Text("double(3)  →  6", font="monospace", font_size=34, t2c={"double": ACCENT, "3": GOLD, "6": MINT}).move_to([3.05, -1.25, 0]),
            label("Verified types · Instant refactor confidence", 3.05, -2.02, 18, MUTED),
        )

        spent = 0.0
        self.play(FadeIn(title3), FadeIn(code_panel), *self.activate_dot(dots, 2), run_time=0.7); spent += 0.7
        w1 = max(0.6, slot3 * 0.36 - spent)
        self.wait(w1); spent += w1
        self.play(FadeIn(bad_card), run_time=0.7); spent += 0.7
        w2 = max(0.6, slot3 * 0.66 - spent)
        self.wait(w2); spent += w2
        self.play(FadeIn(good_card), run_time=0.7); spent += 0.7
        self.wait_rest(slot3, spent + 0.45)
        beat3_group = VGroup(title3, code_panel, bad_card, good_card)
        self.play(FadeOut(beat3_group), run_time=0.45)

        # ── Beat 4: Gradual, Practical & Scalable ───────────────────────────
        slot4 = beat_slot("why-typescript", "gradual", 12.5)
        title4 = label("Gradual Types That Scale With You", 0, 2.55, 40, WHITE)

        outer_ts = box(-3.1, -0.35, 5.2, 3.65, color=TS_BLUE, fill="#182438", radius=0.22, stroke_width=2.5)
        outer_lbl = label("TypeScript", -3.1, 1.02, 30, TS_BLUE)
        outer_sub = label("Types · Interfaces · Tooling", -3.1, 0.56, 19, MUTED)
        inner_js = box(-3.1, -0.95, 4.15, 1.85, color=GOLD, fill="#2b251c", radius=0.18, stroke_width=2)
        inner_lbl = label("JavaScript", -3.1, -0.68, 28, GOLD)
        inner_sub = label("Every valid JS file works here", -3.1, -1.2, 18, MUTED)
        superset = VGroup(outer_ts, outer_lbl, outer_sub, inner_js, inner_lbl, inner_sub)

        infer_card = box(3.05, 0.42, 5.5, 2.1, color=LINE, fill=PANEL_DARK)
        infer_hdr = label("TYPE INFERENCE", 3.05, 1.12, 19, ACCENT, font="monospace")
        infer_code = Text(
            "const units = mineCompute(3);",
            font="monospace",
            font_size=24,
            t2c={"const": ACCENT, "units": INPUT, "3": GOLD},
        ).move_to([3.05, 0.46, 0])
        infer_tag = VGroup(
            box(3.05, -0.18, 3.4, 0.54, color=TS_BLUE, fill="#192842", radius=0.1),
            label("inferred: number", 3.05, -0.18, 20, TS_BLUE, font="monospace"),
        )
        scale_card = VGroup(
            box(3.05, -1.55, 5.5, 1.25, color=MINT, fill="#182b27"),
            label("10-line scripts  →  large codebases", 3.05, -1.35, 22, MINT),
            label("Clean syntax without boilerplate", 3.05, -1.82, 19, MUTED),
        )

        spent = 0.0
        self.play(FadeIn(title4), FadeIn(outer_ts), FadeIn(outer_lbl), FadeIn(outer_sub),
                  *self.activate_dot(dots, 3), run_time=0.7); spent += 0.7
        self.play(FadeIn(inner_js), FadeIn(inner_lbl), FadeIn(inner_sub), run_time=0.65); spent += 0.65
        w1 = max(0.6, slot4 * 0.36 - spent)
        self.wait(w1); spent += w1
        self.play(FadeIn(infer_card), FadeIn(infer_hdr), FadeIn(infer_code), FadeIn(infer_tag), run_time=0.75); spent += 0.75
        w2 = max(0.6, slot4 * 0.66 - spent)
        self.wait(w2); spent += w2
        self.play(FadeIn(scale_card), run_time=0.65); spent += 0.65
        self.wait_rest(slot4, spent + 0.45)
        beat4_group = VGroup(title4, superset, infer_card, infer_hdr, infer_code, infer_tag, scale_card)
        self.play(FadeOut(beat4_group), run_time=0.45)

        # ── Beat 5: Core Foundry Kickoff (Local PC + Bun) ───────────────────
        slot5 = beat_slot("why-typescript", "foundry", 12.0)
        title5 = label("Your First Language in the Core Foundry", 0, 2.55, 38, WHITE)

        def stage(x, badge, heading, sub, color, fill):
            return VGroup(
                box(x, 0.25, 3.45, 2.35, color=color, fill=fill, stroke_width=2.5),
                label(badge, x, 1.02, 18, color, font="monospace"),
                label(heading, x, 0.28, 27, WHITE),
                label(sub, x, -0.35, 19, MUTED),
            )

        s1 = stage(-4.45, "STEP 01 · CODE", "TypeScript", "src/warehouse.ts", TS_BLUE, "#182438")
        s2 = stage(0.0, "STEP 02 · LOCAL PC", "Bun Runtime", "Runs on your machine", INPUT, "#2b211c")
        s3 = stage(4.45, "STEP 03 · ONLINE", "Core Foundry", "Brain · RAM · Warehouse", MINT, "#182d29")
        a1 = Arrow([-2.65, 0.25, 0], [-1.8, 0.25, 0], buff=0.06, stroke_width=4, color=TS_BLUE)
        a2 = Arrow([1.8, 0.25, 0], [2.65, 0.25, 0], buff=0.06, stroke_width=4, color=MINT)

        footer = VGroup(
            box(0, -2.25, 10.8, 0.95, color=ACCENT, fill="#221b2e", radius=0.16),
            label("Master foundations here  →  Servers · Containers · Python · C# · Rust", 0, -2.25, 22, WHITE),
        )

        spent = 0.0
        self.play(FadeIn(title5), FadeIn(s1), *self.activate_dot(dots, 4), run_time=0.7); spent += 0.7
        self.play(ShowCreation(a1), FadeIn(s2), run_time=0.7); spent += 0.7
        self.play(ShowCreation(a2), FadeIn(s3), run_time=0.7); spent += 0.7
        w1 = max(0.6, slot5 * 0.52 - spent)
        self.wait(w1); spent += w1
        self.play(FadeIn(footer), run_time=0.65); spent += 0.65
        self.wait_rest(slot5, spent)
        self.wait(tail_out)
