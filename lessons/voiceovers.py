#!/usr/bin/env python3
"""Generate ElevenLabs voiceovers for foundry_protocol presentations and Manim videos."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

LESSONS_DIR = Path(__file__).resolve().parent
PROJECT_DIR = LESSONS_DIR.parent
SCRIPTS_PATH = LESSONS_DIR / "scripts.json"
AUDIO_DIR = LESSONS_DIR / "audio"
SLIDE_AUDIO_DIR = PROJECT_DIR / "src" / "media" / "narration"


def run(cmd: list[str], *, check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, check=check, text=True, capture_output=True)


def probe_duration(path: Path) -> float:
    proc = run([
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(path),
    ])
    return round(float(proc.stdout.strip()), 3)


def synthesize(
    text: str,
    out_path: Path,
    *,
    voice_id: str,
    model_id: str,
    previous_text: str | None = None,
    next_text: str | None = None,
    force: bool = False,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cache_key = hashlib.sha256(
        json.dumps(
            {
                "text": text,
                "voice_id": voice_id,
                "model_id": model_id,
                "previous_text": previous_text,
                "next_text": next_text,
                "stability": 0.55,
                "similarity_boost": 0.78,
                "format": "mp3_44100_128",
            },
            sort_keys=True,
        ).encode()
    ).hexdigest()
    stamp = out_path.with_suffix(out_path.suffix + ".sha256")
    if not force and out_path.exists() and stamp.exists() and stamp.read_text().strip() == cache_key:
        print(f"  [cached] {out_path.relative_to(PROJECT_DIR)}")
        return

    cmd = [
        "elevenlabs", "text-to-speech", "convert",
        "--voice-id", voice_id,
        "--model-id", model_id,
        "--output-format", "mp3_44100_128",
        "--voice-settings.stability", "0.55",
        "--voice-settings.similarity-boost", "0.78",
        "--text", text,
        "-o", str(out_path),
    ]
    if previous_text:
        cmd.extend(["--previous-text", previous_text])
    if next_text:
        cmd.extend(["--next-text", next_text])

    print(f"  [tts]    {out_path.relative_to(PROJECT_DIR)}")
    proc = run(cmd, check=False)
    if proc.returncode != 0:
        sys.stderr.write(f"ElevenLabs TTS failed for {out_path}:\n{proc.stderr}\n{proc.stdout}\n")
        raise SystemExit(proc.returncode)
    stamp.write_text(cache_key + "\n")


def build_combined_track(
    scene_id: str,
    lead_in: float,
    tail_out: float,
    beats: list[dict],
    beat_files: list[Path],
    out_m4a: Path,
) -> dict:
    """Concatenate beat clips with exact silence intervals so Manim timing matches audio."""
    sample_rate = 44100
    inputs: list[str] = []
    filters: list[str] = []
    concat_labels: list[str] = []
    beat_timings: dict[str, dict[str, float]] = {}

    def silence_filter(label: str, seconds: float) -> str:
        return f"aevalsrc=0:d={seconds:.3f}:s={sample_rate}:c=mono[{label}]"

    cursor = 0.0
    if lead_in > 0:
        filters.append(silence_filter("lead", lead_in))
        concat_labels.append("[lead]")
        cursor += lead_in

    for idx, (beat, path) in enumerate(zip(beats, beat_files)):
        dur = probe_duration(path)
        start = round(cursor, 3)
        end = round(cursor + dur, 3)
        pad_after = float(beat.get("pad_after", 0.35))
        beat_timings[beat["id"]] = {
            "start": start,
            "duration": dur,
            "end": end,
            "pad_after": pad_after,
            "slot": round(dur + pad_after, 3),
        }
        inputs.extend(["-i", str(path)])
        filters.append(f"[{idx}:a]aresample={sample_rate},aformat=channel_layouts=mono[a{idx}]")
        concat_labels.append(f"[a{idx}]")
        cursor += dur

        if pad_after > 0:
            filters.append(silence_filter(f"p{idx}", pad_after))
            concat_labels.append(f"[p{idx}]")
            cursor += pad_after

    if tail_out > 0:
        filters.append(silence_filter("tail", tail_out))
        concat_labels.append("[tail]")
        cursor += tail_out

    n_segments = len(concat_labels)
    filter_complex = ";".join(filters) + f";{''.join(concat_labels)}concat=n={n_segments}:v=0:a=1[out]"

    out_m4a.parent.mkdir(parents=True, exist_ok=True)
    proc = run(
        [
            "ffmpeg", "-v", "error", "-y",
            *inputs,
            "-filter_complex", filter_complex,
            "-map", "[out]",
            "-c:a", "aac", "-b:a", "128k", "-ar", str(sample_rate),
            str(out_m4a),
        ],
        check=False,
    )
    if proc.returncode != 0:
        sys.stderr.write(f"ffmpeg concat failed for {scene_id}:\n{proc.stderr}\n")
        raise SystemExit(proc.returncode)

    total_duration = probe_duration(out_m4a)
    return {
        "audio": str(out_m4a.relative_to(LESSONS_DIR)),
        "lead_in": lead_in,
        "tail_out": tail_out,
        "total_duration": total_duration,
        "beats": beat_timings,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate ElevenLabs voiceovers for foundry_protocol.")
    parser.add_argument("--force", action="store_true", help="Regenerate audio even if cached.")
    parser.add_argument("--only", choices=["videos", "slides", "all"], default="all")
    args = parser.parse_args()

    config = json.loads(SCRIPTS_PATH.read_text())
    voice_id = os.environ.get("ELEVENLABS_VOICE_ID", config["voice_id"])
    model_id = os.environ.get("ELEVENLABS_MODEL_ID", config["model_id"])

    timings_path = AUDIO_DIR / "timings.json"
    timings = json.loads(timings_path.read_text()) if timings_path.exists() else {}

    if args.only in ("videos", "all"):
        print("Generating video narration tracks...")
        for scene_id, spec in config["videos"].items():
            beats = spec["beats"]
            beat_files: list[Path] = []
            for idx, beat in enumerate(beats):
                prev_text = beats[idx - 1]["text"] if idx > 0 else None
                next_text = beats[idx + 1]["text"] if idx + 1 < len(beats) else None
                clip_path = AUDIO_DIR / "beats" / f"{scene_id}-{beat['id']}.mp3"
                synthesize(
                    beat["text"],
                    clip_path,
                    voice_id=voice_id,
                    model_id=model_id,
                    previous_text=prev_text,
                    next_text=next_text,
                    force=args.force,
                )
                beat_files.append(clip_path)

            combined_path = AUDIO_DIR / f"{scene_id}.m4a"
            timings[scene_id] = build_combined_track(
                scene_id,
                float(spec.get("lead_in", 0.3)),
                float(spec.get("tail_out", 0.6)),
                beats,
                beat_files,
                combined_path,
            )
            print(f"  [track]  {combined_path.relative_to(PROJECT_DIR)} ({timings[scene_id]['total_duration']:.2f}s)")

        timings_path.parent.mkdir(parents=True, exist_ok=True)
        timings_path.write_text(json.dumps(timings, indent=2) + "\n")

    if args.only in ("slides", "all"):
        print("Generating lesson slide voiceovers...")
        for slide_id, text in config["slides"].items():
            out_mp3 = SLIDE_AUDIO_DIR / f"{slide_id}.mp3"
            synthesize(
                text,
                out_mp3,
                voice_id=voice_id,
                model_id=model_id,
                force=args.force,
            )

    print("Done.")


if __name__ == "__main__":
    main()
