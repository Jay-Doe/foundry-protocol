import json
from pathlib import Path

from manimlib import (
    Arrow, DOWN, LEFT, RIGHT, FadeIn, FadeOut, RoundedRectangle, Scene,
    ShowCreation, Text, Transform, VGroup,
)

LESSONS_DIR = Path(__file__).resolve().parent
COLORS = json.loads((LESSONS_DIR / "colors.json").read_text())
TIMINGS_PATH = LESSONS_DIR / "audio" / "timings.json"
TIMINGS = json.loads(TIMINGS_PATH.read_text()) if TIMINGS_PATH.exists() else {}

RULE = COLORS["function"]
INPUT = COLORS["input"]
OUTPUT = COLORS["output"]
TYPE = COLORS["type"]
SERIAL = COLORS["serial"]
PARALLEL = COLORS["parallel"]
WHITE = "#EEEAF6"
MUTED = "#ACA7BE"
LINE = "#66597D"
PANEL = "#242234"


def label(value, x, y, size, color=WHITE):
    return Text(value, font="sans-serif", font_size=size).set_color(color).move_to([x, y, 0])


def box(x, y, width, height, color=LINE, fill=PANEL):
    return RoundedRectangle(
        width=width, height=height, corner_radius=0.23,
        stroke_color=color, stroke_width=2, fill_color=fill, fill_opacity=1,
    ).move_to([x, y, 0])


def beat_slot(scene_id: str, beat_id: str, default: float) -> float:
    return float(TIMINGS.get(scene_id, {}).get("beats", {}).get(beat_id, {}).get("slot", default))


def scene_edge(scene_id: str, key: str, default: float) -> float:
    return float(TIMINGS.get(scene_id, {}).get(key, default))


class FunctionMapping(Scene):
    def construct(self):
        stations = VGroup(
            box(-7, 0.6, 3.1, 2.5, INPUT),
            box(0, 0.6, 3.9, 2.85, RULE),
            box(7, 0.6, 3.1, 2.5, OUTPUT),
            label("INPUT", -7, 2.55, 39, INPUT),
            label("RULE", 0, 2.55, 39, RULE),
            label("OUTPUT", 7, 2.55, 39, OUTPUT),
            label("× 2", 0, 0.6, 88, RULE),
        )
        links = VGroup(*[
            Arrow([start, 0.6, 0], [end, 0.6, 0], buff=0.18, stroke_width=4, color=LINE)
            for start, end in [(-5.4, -2.05), (2.05, 5.4)]
        ])
        self.add(stations, links)

        self.wait(scene_edge("function-mapping", "lead_in", 0.3))
        self.wait(beat_slot("function-mapping", "intro", 0.4))

        for value, beat_id in ((4, "first"), (7, "second")):
            slot = beat_slot("function-mapping", beat_id, 2.85)
            incoming = label(str(value), -7, 0.6, 88, INPUT)
            outgoing = label(str(value * 2), 7, 0.6, 88, OUTPUT)
            equation = Text(
                f"f({value}) = 2 × {value} = {value * 2}", font_size=61,
                t2c={"f": RULE, str(value): INPUT, "2 ×": RULE, str(value * 2): OUTPUT},
            ).move_to([0, -2.35, 0])
            left_signal = links[0].copy().set_color(INPUT)
            right_signal = links[1].copy().set_color(OUTPUT)
            spent = 0.0
            self.play(FadeIn(incoming), run_time=0.35); spent += 0.35
            self.play(ShowCreation(left_signal), run_time=0.55); spent += 0.55
            self.play(ShowCreation(right_signal), FadeIn(outgoing), run_time=0.6); spent += 0.6
            self.play(FadeIn(equation), run_time=0.3); spent += 0.3
            fade_time = 0.3 if value == 4 else 0.0
            self.wait(max(0.2, slot - spent - fade_time))
            if value == 4:
                self.play(FadeOut(VGroup(incoming, outgoing, equation, left_signal, right_signal)), run_time=0.3)

        self.wait(scene_edge("function-mapping", "tail_out", 0.6))


class FunctionParts(Scene):
    def construct(self):
        code = VGroup(
            Text("function triple(input: number): number {", font="monospace", font_size=53,
                 t2c={"function": RULE, "triple": RULE, "input": INPUT, "number": TYPE}),
            Text("return input * 3;", font="monospace", font_size=53,
                 t2c={"return": OUTPUT, "input": INPUT}),
            Text("}", font="monospace", font_size=53),
        ).arrange(DOWN, aligned_edge=LEFT, buff=0.37)
        code[1].shift(RIGHT * 0.8)
        code.set_max_width(16.6).move_to([0, -0.5, 0])
        labels = VGroup(
            label("PARAMETER", -6.1, 2.55, 41, INPUT),
            label("TYPE", 0, 2.55, 41, TYPE),
            label("RETURN", 6.1, 2.55, 41, OUTPUT),
        )
        self.add(box(0, -0.5, 18.2, 4.65))
        self.wait(scene_edge("function-parts", "lead_in", 0.3))

        header_slot = beat_slot("function-parts", "header", 1.5)
        self.play(FadeIn(code[0]), FadeIn(labels[0]), FadeIn(labels[1]), run_time=0.6)
        self.wait(max(0.3, header_slot - 0.6))

        body_slot = beat_slot("function-parts", "body", 3.0)
        self.play(FadeIn(code[1]), FadeIn(code[2]), FadeIn(labels[2]), run_time=0.6)
        self.wait(max(0.4, body_slot - 0.6))
        self.wait(scene_edge("function-parts", "tail_out", 0.6))


class ParallelLanes(Scene):
    def construct(self):
        self.add(
            label("SERIAL", -7.5, 2.53, 47, SERIAL),
            label("PARALLEL", -7.5, -0.22, 47, PARALLEL),
            label("One item per step", 5.9, 2.53, 41, MUTED),
            label("Four items in one step", 5.45, -0.22, 41, MUTED),
        )
        positions = [-7.3, -2.45, 2.45, 7.3]
        serial, parallel = [
            VGroup(*[
                VGroup(box(x, y, 3.65, 1.65), label(str(index), x, y, 60))
                for index, x in enumerate(positions, 1)
            ])
            for y in (1, -1.78)
        ]
        self.add(serial, parallel)
        self.wait(scene_edge("parallel-lanes", "lead_in", 0.3))
        self.wait(beat_slot("parallel-lanes", "intro", 0.35))

        def finish(item, color):
            plate, number = item
            done = plate.copy().set_stroke(color).set_fill("#273737" if color == PARALLEL else "#3A2D2A", opacity=1)
            return (Transform(plate, done), Transform(number, number.copy().set_color(color)))

        serial_slot = beat_slot("parallel-lanes", "serial", 2.52)
        per_item = max(0.45, serial_slot / len(serial))
        for item in serial:
            self.play(*finish(item, SERIAL), run_time=0.4)
            self.wait(max(0.05, per_item - 0.4))

        parallel_slot = beat_slot("parallel-lanes", "parallel", 1.7)
        self.play(*(effect for item in parallel for effect in finish(item, PARALLEL)), run_time=0.45)
        self.wait(max(0.3, parallel_slot - 0.45))
        self.wait(scene_edge("parallel-lanes", "tail_out", 0.6))
