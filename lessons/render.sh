#!/usr/bin/env bash
set -euo pipefail

project_dir=$(cd "$(dirname "$0")/.." && pwd)
manim_checkout=${MANIM_CHECKOUT:-"$project_dir/../manim"}
audio_dir="$project_dir/lessons/audio"
render_dir=$(mktemp -d "${TMPDIR:-/tmp}/foundry-lessons.XXXXXX")
trap 'rm -rf -- "$render_dir"' EXIT

if [[ "${REGENERATE_VOICEOVERS:-0}" == "1" || ! -f "$audio_dir/timings.json" ]]; then
  python3 "$project_dir/lessons/voiceovers.py"
fi

mux_video() {
  local raw_video="$1"
  local asset="$2"
  local audio_track="$audio_dir/$asset.m4a"
  local out_mp4="$project_dir/src/media/$asset.mp4"
  local out_png="$project_dir/src/media/$asset.png"

  if [[ -f "$audio_track" ]]; then
    ffmpeg -v error -y -i "$raw_video" -i "$audio_track" \
      -map 0:v:0 -map 1:a:0 \
      -c:v libx264 -profile:v main -crf 19 -pix_fmt yuv420p \
      -c:a aac -b:a 128k -movflags +faststart "$out_mp4"
  else
    ffmpeg -v error -y -i "$raw_video" -an \
      -c:v libx264 -profile:v main -crf 19 -pix_fmt yuv420p \
      -movflags +faststart "$out_mp4"
  fi
  ffmpeg -v error -y -sseof -0.4 -i "$raw_video" -frames:v 1 -update 1 "$out_png"
}

cd "$render_dir"
PYTHONDONTWRITEBYTECODE=1 uvx --python 3.12 --with av --from "$manim_checkout" manimgl \
  "$project_dir/lessons/foundations.py" -w -a -r 960x384 --fps 30 -c '#141522' --video_dir "$render_dir"

for scene in FunctionMapping FunctionParts ParallelLanes; do
  case "$scene" in
    FunctionMapping) asset=function-mapping ;;
    FunctionParts) asset=function-parts ;;
    ParallelLanes) asset=parallel-lanes ;;
  esac
  mux_video "$scene.mp4" "$asset"
done

PYTHONDONTWRITEBYTECODE=1 uvx --python 3.12 --with av --from "$manim_checkout" manimgl \
  "$project_dir/lessons/why_typescript.py" -w -a -r 1280x720 --fps 30 -c '#141522' --video_dir "$render_dir"

mux_video "WhyTypeScript.mp4" "why-typescript"
