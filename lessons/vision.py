import json
from pathlib import Path

from manimlib import (
    Arrow, Circle, DashedLine, Dot, FadeIn, FadeOut, LEFT, Line, RIGHT,
    Rectangle, RoundedRectangle, Scene, ShowCreation, Square, Text,
    Transform, UP, DOWN, VGroup,
)

LESSONS_DIR = Path(__file__).resolve().parent
COLORS = json.loads((LESSONS_DIR / "colors.json").read_text())
TIMINGS_PATH = LESSONS_DIR / "audio" / "timings.json"
TIMINGS = json.loads(TIMINGS_PATH.read_text()) if TIMINGS_PATH.exists() else {}

RULE = COLORS["function"]
INPUT = COLORS["input"]
ARG = COLORS["argument"]
OUTPUT = COLORS["output"]
TYPE = COLORS["type"]
SERIAL = COLORS["serial"]
PARALLEL = COLORS["parallel"]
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


class VisionRowMajor(Scene):
    """960x384: 8x8 grayscale frame unrolling row-by-row into pixels[0..63]."""

    def construct(self):
        # Left panel: 8x8 image grid
        cell = 0.56
        grid_cx, grid_cy = -5.6, 0.15
        tiles = VGroup()
        row3_tiles = VGroup()
        target_cell = None
        for y in range(8):
            for x in range(8):
                val = 25 + int(x * 22 + y * 10)
                sq = Square(side_length=cell * 0.92).set_stroke("#3d3a55", width=1.2)
                sq.set_fill(gray_hex(val), opacity=1)
                sq.move_to([
                    grid_cx + (x - 3.5) * cell,
                    grid_cy + (3.5 - y) * cell,
                    0,
                ])
                tiles.add(sq)
                if y == 3:
                    row3_tiles.add(sq)
                if x == 5 and y == 3:
                    target_cell = sq

        grid_title = label("2D FRAME  (8 × 8 u8)", grid_cx, 2.95, 30, TYPE, font="monospace")
        axis_x = label("x = 0..7 →", grid_cx, -2.55, 24, MUTED, font="monospace")

        # Right panel: flattened row-major memory strip (row 3 expanded)
        strip_title = label("1D MEMORY  pixels[y * 8 + x]", 3.3, 2.95, 30, INPUT, font="monospace")
        strip_box = box(3.3, 0.55, 10.6, 2.2, color=LINE, fill=PANEL_DARK)
        strip_cells = VGroup()
        for i in range(8):
            val = 25 + int(i * 22 + 3 * 10)
            c = box(-1.0 + i * 1.23, 0.55, 1.05, 1.05, color="#494563", fill=gray_hex(val), radius=0.08, stroke_width=1.8)
            idx_lbl = label(str(24 + i), -1.0 + i * 1.23, -0.25, 20, MUTED, font="monospace")
            val_lbl = label(str(val), -1.0 + i * 1.23, 0.55, 22, "#141522" if val > 130 else WHITE, font="monospace")
            strip_cells.add(VGroup(c, val_lbl, idx_lbl))

        dots_l = label("0..23", -1.65, 1.35, 19, MUTED, font="monospace")
        dots_r = label("32..63", 7.85, 1.35, 19, MUTED, font="monospace")
        row_tag = label("row y = 3", 3.3, 1.35, 22, ARG, font="monospace")

        formula = Text(
            "pixels[3 * 8 + 5] = pixels[29] = 165",
            font="monospace", font_size=36,
            t2c={"pixels": TYPE, "3": ARG, "8": TYPE, "5": INPUT, "29": OUTPUT, "165": OUTPUT},
        ).move_to([3.3, -1.75, 0])

        link = Arrow([-3.1, 0.45, 0], [-2.15, 0.55, 0], buff=0.08, stroke_width=3.5, color=ARG)

        self.add(grid_title, axis_x, tiles, strip_title, strip_box, dots_l, dots_r)
        self.wait(scene_edge("vision-row-major", "lead_in", 0.3))

        # Beat 1: highlight row 3 and unroll
        row_highlight = box(grid_cx, grid_cy + (3.5 - 3) * cell, cell * 8.05, cell * 1.02, color=ARG, fill=PANEL, radius=0.05, stroke_width=3).set_fill(opacity=0)
        self.play(ShowCreation(row_highlight), FadeIn(row_tag), ShowCreation(link), run_time=0.65)
        self.play(FadeIn(strip_cells), run_time=0.75)
        self.wait(max(0.2, beat_slot("vision-row-major", "unroll", 2.2) - 1.4))

        # Beat 2: pinpoint (x=5, y=3) -> index 29
        px_ring = Square(side_length=cell * 1.04).set_stroke(OUTPUT, width=4).move_to(target_cell.get_center())
        slot_ring = box(-1.0 + 5 * 1.23, 0.55, 1.15, 1.15, color=OUTPUT, fill=PANEL, radius=0.09, stroke_width=3.8).set_fill(opacity=0)
        self.play(ShowCreation(px_ring), ShowCreation(slot_ring), FadeIn(formula), run_time=0.75)
        self.wait(max(0.3, beat_slot("vision-row-major", "index", 2.8) - 0.75))
        self.wait(scene_edge("vision-row-major", "tail_out", 0.6))


class VisionScanVsGpu(Scene):
    """960x384: Serial CPU 8 px/cyc overflowing on pass 2 vs GPU SIMD flat 2 cyc."""

    def construct(self):
        self.add(
            label("CPU SCAN  (8 px / cycle)", -5.9, 2.75, 29, SERIAL, font="monospace"),
            label("12-cycle budget ceiling", 5.5, 2.75, 26, MUTED),
            label("GPU SIMD  (4 lanes)", -6.2, -0.35, 29, PARALLEL, font="monospace"),
            label("2-cyc flat transfer + 16 waves", 5.0, -0.35, 26, MUTED),
        )

        # Budget bar frame (x: -8.6 .. +3.4 = 12 cycles -> 1 unit per cycle)
        bar_left = -8.6
        cpu_track = box(-2.6, 1.45, 12.0, 1.35, color=LINE, fill=PANEL_DARK, radius=0.14)
        ceiling = DashedLine([3.4, 0.45, 0], [3.4, 2.45, 0], stroke_color=ANOMALY, stroke_width=3.5)
        ceiling_lbl = label("12 cyc", 3.4, 0.15, 21, ANOMALY, font="monospace")

        gpu_track = box(-2.6, -1.65, 12.0, 1.35, color=LINE, fill=PANEL_DARK, radius=0.14)
        self.add(cpu_track, ceiling, ceiling_lbl, gpu_track)

        pass1 = box(bar_left + 4.0, 1.45, 7.9, 1.02, color=SERIAL, fill="#40312a", radius=0.1)
        pass1_txt = label("Pass 1: histogram + thresh (8 cyc)", bar_left + 4.0, 1.45, 22, SERIAL, font="monospace")
        pass2 = box(bar_left + 12.0, 1.45, 7.9, 1.02, color=ANOMALY, fill="#4b232c", radius=0.1)
        pass2_txt = label("Pass 2: +8 → OVERFLOW!", 4.5, 1.45, 22, ANOMALY, font="monospace")

        # GPU bar: 2-cyc PCIe transfer + compact 4-lane wave indicator
        gpu_xfer = box(bar_left + 1.0, -1.65, 1.9, 1.02, color=TYPE, fill="#213248", radius=0.1)
        gpu_xfer_txt = label("2 cyc", bar_left + 1.0, -1.65, 20, TYPE, font="monospace")
        waves = VGroup(*[
            box(bar_left + 2.55 + i * 0.62, -1.65, 0.50, 0.96, color=PARALLEL, fill="#203b35", radius=0.06, stroke_width=1.6)
            for i in range(10)
        ])
        gpu_done = label("64 px done · 10 cyc free!", 5.9, -1.65, 24, PARALLEL, font="monospace")

        self.wait(scene_edge("vision-scan-vs-gpu", "lead_in", 0.3))
        self.play(FadeIn(pass1), FadeIn(pass1_txt), run_time=0.7)
        self.wait(max(0.2, beat_slot("vision-scan-vs-gpu", "pass1", 1.8) - 0.7))

        # Clip pass 2 slightly right of ceiling for dramatic overflow callout
        overflow_chip = box(6.35, 1.45, 4.9, 1.02, color=ANOMALY, fill="#4b232c", radius=0.1, stroke_width=2.8)
        self.play(Transform(pass2, overflow_chip), FadeIn(pass2_txt.move_to([6.35, 1.45, 0])), run_time=0.65)
        self.wait(max(0.25, beat_slot("vision-scan-vs-gpu", "overflow", 2.0) - 0.65))

        self.play(FadeIn(gpu_xfer), FadeIn(gpu_xfer_txt), run_time=0.45)
        self.play(FadeIn(waves, lag_ratio=0.07), FadeIn(gpu_done), run_time=0.95)
        self.wait(max(0.3, beat_slot("vision-scan-vs-gpu", "gpu", 2.4) - 1.4))
        self.wait(scene_edge("vision-scan-vs-gpu", "tail_out", 0.6))


class VisionStencilSobel(Scene):
    """960x384: 3x3 Window3x3 + edge-replicated halo sliding over a vertical edge with Sobel Gx."""

    def construct(self):
        cell = 0.62
        # Left: 6x6 frame with 1-cell halo border (dashed amber)
        src_cx, src_cy = -5.6, -0.05
        out_cx, out_cy = 5.6, -0.05
        self.add(
            label("INPUT + HALO BORDER", src_cx, 2.9, 26, ARG, font="monospace"),
            label("SOBEL Gx KERNEL", 0.0, 2.9, 26, RULE, font="monospace"),
            label("EDGE MAP OUTPUT", out_cx, 2.9, 26, OUTPUT, font="monospace"),
        )

        # Halo outer dashed ring
        halo_box = DashedLine([src_cx - 2.35, src_cy + 2.35, 0], [src_cx + 2.35, src_cy + 2.35, 0], color=ARG)
        halo_rect = VGroup(
            halo_box,
            DashedLine([src_cx + 2.35, src_cy + 2.35, 0], [src_cx + 2.35, src_cy - 2.35, 0], color=ARG),
            DashedLine([src_cx + 2.35, src_cy - 2.35, 0], [src_cx - 2.35, src_cy - 2.35, 0], color=ARG),
            DashedLine([src_cx - 2.35, src_cy - 2.35, 0], [src_cx - 2.35, src_cy + 2.35, 0], color=ARG),
        )

        src_vals = [[30 if x < 3 else 220 for x in range(6)] for y in range(6)]
        src_grid = VGroup()
        out_cells = {}
        for y in range(6):
            for x in range(6):
                v = src_vals[y][x]
                sq = Square(side_length=cell * 0.92).set_stroke("#3d3a55", width=1.1).set_fill(gray_hex(v), opacity=1)
                sq.move_to([src_cx + (x - 2.5) * cell, src_cy + (2.5 - y) * cell, 0])
                src_grid.add(sq)

                osq = Square(side_length=cell * 0.92).set_stroke("#3d3a55", width=1.1).set_fill(PANEL_DARK, opacity=1)
                osq.move_to([out_cx + (x - 2.5) * cell, out_cy + (2.5 - y) * cell, 0])
                out_cells[(x, y)] = osq

        out_grid = VGroup(*out_cells.values())
        self.add(src_grid, halo_rect, out_grid)

        # Center: 3x3 Sobel Gx kernel matrix
        gx = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]]
        kernel_grp = VGroup()
        for r in range(3):
            for c in range(3):
                w = gx[r][c]
                col = OUTPUT if w > 0 else ANOMALY if w < 0 else MUTED
                kb = box((c - 1) * 0.95, 0.25 + (1 - r) * 0.95, 0.84, 0.84, color=RULE, fill=PANEL)
                kt = label(f"{w:+d}" if w else "0", (c - 1) * 0.95, 0.25 + (1 - r) * 0.95, 28, col, font="monospace")
                kernel_grp.add(VGroup(kb, kt))
        self.add(kernel_grp)
        halo_note = label("edge-replicated (+1 cyc)", src_cx, -2.8, 22, ARG, font="monospace")
        sum_lbl = label("flat → 0  |  edge → 255", 0.0, -2.1, 24, OUTPUT, font="monospace")
        self.add(halo_note, sum_lbl)

        self.wait(scene_edge("vision-stencil-sobel", "lead_in", 0.3))
        lens = Square(side_length=cell * 3.02).set_stroke(INPUT, width=4.0)

        # Slide window across row 2: x=1 (flat=0), x=2 (edge=255), x=3 (edge=255), x=4 (flat=0)
        steps = [(1, 2, "#242234", "0"), (2, 2, ANOMALY, "255"), (3, 2, ANOMALY, "255"), (4, 2, "#242234", "0")]
        eq = label("Σ(win × Gx) = 0", 0.0, -2.8, 26, TYPE, font="monospace")
        self.add(eq)
        for idx, (x, y, fill_col, txt) in enumerate(steps):
            pos = [src_cx + (x - 2.5) * cell, src_cy + (2.5 - y) * cell, 0]
            new_eq = label(f"x={x}, y={y} → Gx = {txt}", 0.0, -2.8, 26, ANOMALY if txt != "0" else MUTED, font="monospace")
            target_out = out_cells[(x, y)]
            filled = target_out.copy().set_fill(fill_col, opacity=1).set_stroke(WHITE if txt != "0" else "#3d3a55", width=2)
            if idx == 0:
                lens.move_to(pos)
                self.play(ShowCreation(lens), Transform(target_out, filled), Transform(eq, new_eq), run_time=0.65)
            else:
                self.play(lens.animate.move_to(pos), Transform(target_out, filled), Transform(eq, new_eq), run_time=0.65)
            self.wait(0.45)

        # Fill entire edge columns 2 & 3 at the end for a clean poster frame!
        edge_anims = []
        for y in range(6):
            for x in range(6):
                is_edge = x in (2, 3)
                c = out_cells[(x, y)]
                edge_anims.append(
                    Transform(c, c.copy().set_fill(ANOMALY if is_edge else "#1d2030", opacity=1).set_stroke(OUTPUT if is_edge else "#323047", width=1.6))
                )
        self.play(*edge_anims, run_time=0.65)
        self.wait(scene_edge("vision-stencil-sobel", "tail_out", 0.6))


class VisionBlobFlood(Scene):
    """960x384: Sequential BFS flood-fill + bounding boxes; GPU SIMD marked UNSUITABLE."""

    def construct(self):
        cell = 0.62
        gx, gy = -4.2, -0.1
        self.add(
            label("CPU FLOOD-FILL (4-connected BFS)", gx, 2.9, 27, SERIAL, font="monospace"),
            label("GPU SIMD CHECK", 5.2, 2.9, 27, ANOMALY, font="monospace"),
        )

        # Two bright blobs inside 7x7 grid
        blob_a = {(1, 1), (2, 1), (1, 2), (2, 2)}
        blob_b = {(4, 4), (5, 4), (4, 5)}
        cells = {}
        grid = VGroup()
        for y in range(7):
            for x in range(7):
                on = (x, y) in blob_a or (x, y) in blob_b
                sq = Square(side_length=cell * 0.92).set_stroke("#3d3a55", width=1.2).set_fill("#d8d6e6" if on else PANEL_DARK, opacity=1)
                sq.move_to([gx + (x - 3) * cell, gy + (3 - y) * cell, 0])
                cells[(x, y)] = sq
                grid.add(sq)
        self.add(grid)

        # Right card: why GPU is unsuitable
        card = box(5.2, 0.0, 6.2, 3.6, color=ANOMALY, fill="#2b1b26", stroke_width=2.6)
        c1 = label("gpu.map / gpu.stencil", 5.2, 1.05, 28, WHITE, font="monospace")
        c2 = label("UNSUITABLE", 5.2, 0.15, 40, ANOMALY, font="monospace")
        c3 = label("Neighbor step k depends", 5.2, -0.75, 24, MUTED)
        c4 = label("on visited state k - 1.", 5.2, -1.25, 24, MUTED)
        self.add(card, c1, c2, c3, c4)

        self.wait(scene_edge("vision-blob-flood", "lead_in", 0.3))
        for coord in [(1, 1), (2, 1), (1, 2), (2, 2)]:
            sq = cells[coord]
            self.play(Transform(sq, sq.copy().set_fill(OUTPUT, opacity=1).set_stroke("#103025", width=1.5)), run_time=0.28)
        bbox_a = box(gx + (1.5 - 3) * cell, gy + (3 - 1.5) * cell, cell * 2.08, cell * 2.08, color=OUTPUT, fill=PANEL, radius=0.06, stroke_width=3.6).set_fill(opacity=0)
        lbl_a = label("(1,1) 2×2 a=4", gx + (1.5 - 3) * cell, gy + (3 - 0.15) * cell, 20, OUTPUT, font="monospace")
        self.play(ShowCreation(bbox_a), FadeIn(lbl_a), run_time=0.45)

        for coord in [(4, 4), (5, 4), (4, 5)]:
            sq = cells[coord]
            self.play(Transform(sq, sq.copy().set_fill(TYPE, opacity=1).set_stroke("#122638", width=1.5)), run_time=0.28)
        bbox_b = box(gx + (4.5 - 3) * cell, gy + (3 - 4.5) * cell, cell * 2.08, cell * 2.08, color=TYPE, fill=PANEL, radius=0.06, stroke_width=3.6).set_fill(opacity=0)
        lbl_b = label("(4,4) 2×2 a=3", gx + (4.5 - 3) * cell, gy + (3 - 6.0) * cell, 20, TYPE, font="monospace")
        self.play(ShowCreation(bbox_b), FadeIn(lbl_b), run_time=0.45)
        self.wait(scene_edge("vision-blob-flood", "tail_out", 0.6))


class VisionStreamQueue(Scene):
    """960x384: 10 fps frame tokens contrasting drop-oldest vs drop-newest in a cap-4 FIFO."""

    def construct(self):
        self.add(
            label("drop-oldest  (fresh vision · low latency)", -2.0, 2.75, 28, PARALLEL, font="monospace"),
            label("drop-newest  (keep old · drop incoming)", -2.0, -0.35, 28, SERIAL, font="monospace"),
        )
        slot_x = [-4.2, -2.2, -0.2, 1.8]
        top_slots = VGroup(*[box(x, 1.45, 1.75, 1.25, color=LINE, fill=PANEL_DARK) for x in slot_x])
        bot_slots = VGroup(*[box(x, -1.65, 1.75, 1.25, color=LINE, fill=PANEL_DARK) for x in slot_x])
        self.add(top_slots, bot_slots)

        top_tokens = VGroup(*[
            VGroup(box(slot_x[i], 1.45, 1.45, 0.92, color=PARALLEL, fill="#203b35"), label(f"F{i+1}", slot_x[i], 1.45, 30, PARALLEL, font="monospace"))
            for i in range(4)
        ])
        bot_tokens = VGroup(*[
            VGroup(box(slot_x[i], -1.65, 1.45, 0.92, color=SERIAL, fill="#3b2f24"), label(f"F{i+1}", slot_x[i], -1.65, 30, SERIAL, font="monospace"))
            for i in range(4)
        ])
        self.add(top_tokens, bot_tokens)

        f5_top = VGroup(box(4.8, 1.45, 1.45, 0.92, color=TYPE, fill="#1f3147"), label("F5", 4.8, 1.45, 30, TYPE, font="monospace"))
        f5_bot = VGroup(box(4.8, -1.65, 1.45, 0.92, color=TYPE, fill="#1f3147"), label("F5", 4.8, -1.65, 30, TYPE, font="monospace"))
        dropped_top = label("evict F1", -6.9, 2.28, 24, ANOMALY, font="monospace")
        dropped_bot = label("drop F5", 7.3, -1.65, 25, ANOMALY, font="monospace")
        self.add(label("cap = 4", 7.3, 1.45, 25, MUTED, font="monospace"))

        self.wait(scene_edge("vision-stream-queue", "lead_in", 0.3))
        self.play(FadeIn(f5_top), FadeIn(f5_bot), run_time=0.5)
        self.wait(0.4)

        # drop-oldest shifts F2..F4 left and admits F5, evicting F1
        self.play(
            top_tokens[0].animate.move_to([-6.9, 1.45, 0]).set_opacity(0.42),
            top_tokens[1].animate.move_to([slot_x[0], 1.45, 0]),
            top_tokens[2].animate.move_to([slot_x[1], 1.45, 0]),
            top_tokens[3].animate.move_to([slot_x[2], 1.45, 0]),
            f5_top.animate.move_to([slot_x[3], 1.45, 0]),
            FadeIn(dropped_top),
            # drop-newest rejects F5
            f5_bot.animate.move_to([5.4, -2.55, 0]).set_opacity(0.42),
            FadeIn(dropped_bot),
            run_time=1.05,
        )
        self.wait(scene_edge("vision-stream-queue", "tail_out", 0.8))


class VisionFeaturePlane(Scene):
    """960x384: 2D feature space (area, aspectRatio) with centroids and held-out test points."""

    def construct(self):
        ox, oy = -7.6, -2.35
        ax_x = Arrow([ox, oy, 0], [1.6, oy, 0], buff=0, stroke_width=3, color=LINE)
        ax_y = Arrow([ox, oy, 0], [ox, 2.75, 0], buff=0, stroke_width=3, color=LINE)
        self.add(
            ax_x, ax_y,
            label("area (px)", -2.9, -2.95, 24, TYPE, font="monospace"),
            label("aspect (w/h)", -8.1, 3.05, 22, TYPE, font="monospace"),
            label("HELD-OUT EVALUATION (30 unseen)", 5.5, 2.85, 25, OUTPUT, font="monospace"),
        )

        # Clusters in plot coords
        debris_pts = [(-6.5, -1.3), (-6.1, -0.9), (-5.8, -1.4), (-6.3, -0.7)]
        drone_pts = [(-4.8, 1.8), (-4.2, 1.4), (-3.9, 2.0), (-4.5, 2.1)]
        intruder_pts = [(-0.8, -0.4), (-0.3, -0.8), (-1.2, -0.9), (-0.5, -0.1)]

        def make_dots(pts, color):
            return VGroup(*[Dot([x, y, 0], radius=0.14).set_fill(color, opacity=1).set_stroke("#141522", width=1.5) for x, y in pts])

        d_grp = make_dots(debris_pts, ARG)
        dr_grp = make_dots(drone_pts, TYPE)
        in_grp = make_dots(intruder_pts, ANOMALY)

        # Centroids
        c_debris = Circle(radius=0.28, stroke_color=ARG, stroke_width=3.5).move_to([-6.18, -1.08, 0])
        c_drone = Circle(radius=0.28, stroke_color=TYPE, stroke_width=3.5).move_to([-4.35, 1.82, 0])
        c_intr = Circle(radius=0.28, stroke_color=ANOMALY, stroke_width=3.5).move_to([-0.7, -0.55, 0])

        # Legend & score panel
        card = box(5.5, 0.0, 5.8, 3.8, color=LINE, fill=PANEL)
        leg = VGroup(
            label("● debris   (small)", 5.5, 1.1, 24, ARG, font="monospace"),
            label("● drone    (wide)", 5.5, 0.45, 24, TYPE, font="monospace"),
            label("● intruder (tall)", 5.5, -0.2, 24, ANOMALY, font="monospace"),
            label("Accuracy: ≥ 90%", 5.5, -1.15, 32, OUTPUT, font="monospace"),
        )
        # Decision divider lines
        div1 = DashedLine([-7.2, 0.65, 0], [-2.5, 0.25, 0], stroke_color=RULE, stroke_width=2.5)
        div2 = DashedLine([-2.5, 0.25, 0], [-2.5, -2.25, 0], stroke_color=RULE, stroke_width=2.5)
        div3 = DashedLine([-2.5, 0.25, 0], [0.8, 2.35, 0], stroke_color=RULE, stroke_width=2.5)

        self.add(card, leg)
        self.wait(scene_edge("vision-feature-plane", "lead_in", 0.3))
        self.play(FadeIn(d_grp), FadeIn(dr_grp), FadeIn(in_grp), run_time=0.8)
        self.play(ShowCreation(c_debris), ShowCreation(c_drone), ShowCreation(c_intr), run_time=0.65)
        self.play(ShowCreation(div1), ShowCreation(div2), ShowCreation(div3), run_time=0.65)

        # Held-out test points lighting up mint (correct) + 1 coral edge case
        test_ok = make_dots([(-6.0, -1.2), (-4.1, 1.6), (-0.9, -0.35), (-5.5, -1.0)], OUTPUT)
        test_miss = Dot([-2.4, 0.1, 0], radius=0.17).set_fill(ANOMALY, opacity=1).set_stroke(WHITE, width=2.0)
        self.play(FadeIn(test_ok, lag_ratio=0.15), FadeIn(test_miss), run_time=0.8)
        self.wait(scene_edge("vision-feature-plane", "tail_out", 0.8))
