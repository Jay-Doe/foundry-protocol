import json
from pathlib import Path

from manimlib import (
    Arrow, DashedLine, Dot, FadeIn, FadeOut, LEFT, Line, RIGHT,
    RoundedRectangle, Scene, ShowCreation, Square, Text, Transform, UP, VGroup,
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
SERIAL = COLORS["serial"]
ANOMALY = COLORS.get("anomaly", "#ff8b94")
WHITE = "#EEEAF6"
MUTED = "#ACA7BE"
LINE = "#66597D"
PANEL = "#242234"
PANEL_DARK = "#1a1929"


def label(value, x, y, size, color=WHITE, font="sans-serif"):
    return Text(value, font=font, font_size=size).set_color(color).move_to([x, y, 0])


def box(x, y, width, height, color=LINE, fill=PANEL, radius=0.18, stroke_width=2):
    return RoundedRectangle(
        width=width, height=height, corner_radius=radius,
        stroke_color=color, stroke_width=stroke_width, fill_color=fill, fill_opacity=1,
    ).move_to([x, y, 0])


def gray_hex(val: int) -> str:
    v = max(0, min(255, int(val)))
    return f"#{v:02x}{v:02x}{v:02x}"


def beat_slot(scene_id: str, beat_id: str, default: float) -> float:
    return float(TIMINGS.get(scene_id, {}).get("beats", {}).get(beat_id, {}).get("slot", default))


def scene_edge(scene_id: str, key: str, default: float) -> float:
    return float(TIMINGS.get(scene_id, {}).get(key, default))


class VisionIntro(Scene):
    """1280x720: 4-beat briefing introducing the Optic Array Computer Vision module."""

    def make_header(self):
        divider = Line([-6.3, 3.12, 0], [6.3, 3.12, 0], stroke_color="#2a2938", stroke_width=2)
        tag = label("FOUNDRY_PROTOCOL  ·  OPTIC ARRAY", 0, 3.45, 22, TS_BLUE, font="monospace")
        tag.next_to(divider, UP, buff=0.18).align_to(divider, LEFT)
        dots = VGroup(*[
            Dot([5.9 + i * 0.22, 3.45, 0], radius=0.055, color=c)
            for i, c in enumerate([TS_BLUE, ACCENT, MINT])
        ])
        return VGroup(divider, tag, dots)

    def clear_stage(self, *mobjects):
        if mobjects:
            self.play(*[FadeOut(m) for m in mobjects], run_time=0.4)

    def construct(self):
        self.add(self.make_header())
        self.wait(scene_edge("vision-intro", "lead_in", 0.4))

        # Beat 1: Pixels & Frame contract
        title1 = label("01 · An image is numbers + a contract", -6.2, 2.5, 32, TS_BLUE)
        title1.align_to(Line([-6.3, 0, 0], [0, 0, 0]), LEFT)
        grid = VGroup()
        nums = VGroup()
        for y in range(4):
            for x in range(4):
                v = 30 + x * 45 + y * 30
                sq = Square(side_length=0.92).set_stroke("#464262", width=1.6).set_fill(gray_hex(v), opacity=1)
                sq.move_to([-4.2 + x * 0.98, 0.95 - y * 0.98, 0])
                grid.add(sq)
                nums.add(label(str(v), -4.2 + x * 0.98, 0.95 - y * 0.98, 22, "#141522" if v > 135 else WHITE, font="monospace"))
        contract = box(2.8, -0.35, 5.6, 3.2, color=TS_BLUE, fill=PANEL_DARK)
        c_txt = VGroup(
            label("interface Frame {", 2.8, 0.55, 25, TS_BLUE, font="monospace"),
            label("width: number;", 2.8, 0.0, 24, WHITE, font="monospace"),
            label("height: number;", 2.8, -0.5, 24, WHITE, font="monospace"),
            label("pixels: number[];", 2.8, -1.0, 24, INPUT, font="monospace"),
            label("}", 2.8, -1.48, 25, TS_BLUE, font="monospace"),
        )
        self.play(FadeIn(title1), FadeIn(grid, lag_ratio=0.04), run_time=0.8)
        self.play(FadeIn(nums), FadeIn(contract), FadeIn(c_txt), run_time=0.85)
        self.wait(max(0.5, beat_slot("vision-intro", "pixels", 4.0) - 2.05))
        self.clear_stage(title1, grid, nums, contract, c_txt)

        # Beat 2: CPU bottleneck vs GPU SIMD
        title2 = label("02 · CPU scans saturate; GPU lanes fly", -6.2, 2.5, 32, MINT)
        title2.align_to(Line([-6.3, 0, 0], [0, 0, 0]), LEFT)
        cpu_card = box(-3.1, -0.25, 5.4, 3.3, color=SERIAL, fill=PANEL)
        gpu_card = box(3.1, -0.25, 5.4, 3.3, color=MINT, fill=PANEL)
        cpu_copy = VGroup(
            label("CPU · 8 px / cycle", -3.1, 0.75, 28, SERIAL, font="monospace"),
            label("Pass 1: 8 / 12 cyc", -3.1, -0.05, 24, WHITE, font="monospace"),
            label("Pass 2: OVERFLOW", -3.1, -0.85, 28, ANOMALY, font="monospace"),
        )
        gpu_copy = VGroup(
            label("GPU · 4 SIMD lanes", 3.1, 0.75, 28, MINT, font="monospace"),
            label("Transfer: 2 cyc flat", 3.1, -0.05, 24, WHITE, font="monospace"),
            label("64 px → 16 waves", 3.1, -0.85, 28, MINT, font="monospace"),
        )
        self.play(FadeIn(title2), FadeIn(cpu_card), FadeIn(cpu_copy), run_time=0.75)
        self.play(FadeIn(gpu_card), FadeIn(gpu_copy), run_time=0.75)
        self.wait(max(0.5, beat_slot("vision-intro", "bottleneck", 4.0) - 1.9))
        self.clear_stage(title2, cpu_card, gpu_card, cpu_copy, gpu_copy)

        # Beat 3: 3x3 stencil edges
        title3 = label("03 · Neighborhood stencils detect edges", -6.2, 2.5, 32, ACCENT)
        title3.align_to(Line([-6.3, 0, 0], [0, 0, 0]), LEFT)
        k_grid = VGroup()
        weights = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]]
        for r in range(3):
            for c in range(3):
                w = weights[r][c]
                col = MINT if w > 0 else ANOMALY if w < 0 else MUTED
                k_grid.add(VGroup(
                    box(-2.9 + c * 1.1, 0.75 - r * 1.1, 0.96, 0.96, color=ACCENT, fill=PANEL_DARK),
                    label(f"{w:+d}" if w else "0", -2.9 + c * 1.1, 0.75 - r * 1.1, 30, col, font="monospace"),
                ))
        arrow = Arrow([-0.2, -0.35, 0], [1.4, -0.35, 0], buff=0.1, stroke_width=4, color=GOLD)
        out_card = box(3.5, -0.35, 3.6, 3.2, color=MINT, fill=PANEL_DARK)
        out_txt = VGroup(
            label("Edge Map", 3.5, 0.45, 28, MINT),
            label("+1 halo cycle", 3.5, -0.35, 24, GOLD, font="monospace"),
            label("Gx² + Gy²", 3.5, -1.05, 26, WHITE, font="monospace"),
        )
        self.play(FadeIn(title3), FadeIn(k_grid, lag_ratio=0.05), ShowCreation(arrow), FadeIn(out_card), FadeIn(out_txt), run_time=1.0)
        self.wait(max(0.5, beat_slot("vision-intro", "neighborhoods", 3.8) - 1.4))
        self.clear_stage(title3, k_grid, arrow, out_card, out_txt)

        # Beat 4: Full Optic Array pipeline
        title4 = label("04 · Seven gates: pixels → live classification", -6.2, 2.5, 32, GOLD)
        title4.align_to(Line([-6.3, 0, 0], [0, 0, 0]), LEFT)
        stages = [
            ("V1", "Frame", TS_BLUE),
            ("V2", "CPU Scan", SERIAL),
            ("V3", "GPU Map", MINT),
            ("V4", "Stencil", ACCENT),
            ("V5", "Blobs", SERIAL),
            ("V6", "Stream", GOLD),
            ("V7", "Classify", ANOMALY),
        ]
        nodes = VGroup()
        arrows = VGroup()
        for i, (code, name, col) in enumerate(stages):
            x = -5.4 + i * 1.8
            nodes.add(VGroup(
                box(x, -0.2, 1.52, 1.75, color=col, fill=PANEL),
                label(code, x, 0.25, 26, col, font="monospace"),
                label(name, x, -0.45, 20, WHITE),
            ))
            if i > 0:
                arrows.add(Arrow([x - 1.02, -0.2, 0], [x - 0.78, -0.2, 0], buff=0.03, stroke_width=2.5, color=LINE))
        footer = label("Unlocked after Mission 10 · Directly playable in dev mode", 0, -2.25, 24, MUTED, font="monospace")
        self.play(FadeIn(title4), FadeIn(nodes, lag_ratio=0.1), FadeIn(arrows), FadeIn(footer), run_time=1.35)
        self.wait(max(0.8, beat_slot("vision-intro", "pipeline", 4.2) - 1.35))
        self.wait(scene_edge("vision-intro", "tail_out", 0.8))
