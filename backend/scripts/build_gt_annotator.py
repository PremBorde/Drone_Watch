# ruff: noqa: E501
"""Generate a self-contained offline HTML annotator for the 15 representative GT frames.

Open `backend/data/gt_frames/annotate.html` directly in your browser (no server needed),
draw bounding boxes with consistent classes (`person`, `car`, `truck`, `van`, `motorcycle`,
`bicycle`), and click **Export ground_truth_bbox.json** for `evaluate_detections.py --gt-json`.
"""

from __future__ import annotations

import base64
import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
GT_DIR = REPO_ROOT / "backend" / "data" / "gt_frames"
OUT_HTML = GT_DIR / "annotate.html"

CLASSES = ["person", "car", "truck", "van", "motorcycle", "bicycle"]


def build_annotator() -> Path:
    frame_entries = []
    for jpg in sorted(GT_DIR.glob("*/*.jpg")):
        clip_name = jpg.parent.name
        scenario_id = f"clip-{clip_name.replace('_', '-')}"
        b64 = base64.b64encode(jpg.read_bytes()).decode("ascii")
        frame_entries.append(
            {
                "scenario_id": scenario_id,
                "frame_id": jpg.stem,
                "clip": clip_name,
                "data_url": f"data:image/jpeg;base64,{b64}",
            }
        )

    data_json = json.dumps(frame_entries)
    classes_json = json.dumps(CLASSES)

    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>DroneWatch AI — Manual Ground-Truth Annotator (15 Frames)</title>
<style>
  body {{ font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 16px; }}
  .bar {{ display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }}
  button, select {{ background: #1e293b; color: #e2e8f0; border: 1px solid #475569; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 13px; }}
  button.active {{ background: #0284c7; border-color: #38bdf8; color: #fff; font-weight: 600; }}
  button.export {{ background: #10b981; border-color: #34d399; color: #052e16; font-weight: 700; margin-left: auto; }}
  canvas {{ border: 1px solid #475569; background: #020617; max-width: 100%; cursor: crosshair; display: block; }}
  .meta {{ font-size: 12px; color: #94a3b8; margin-top: 8px; }}
  .boxes {{ margin-top: 10px; display: flex; flex-wrap: wrap; gap: 6px; }}
  .tag {{ background: #1e293b; border: 1px solid #334155; border-radius: 4px; padding: 3px 8px; font-size: 12px; }}
  .tag button {{ padding: 0 4px; margin-left: 6px; border: none; background: transparent; color: #f87171; }}
</style>
</head>
<body>
<h2 style="margin:0 0 8px">DroneWatch AI — Manual Ground-Truth Bounding-Box Annotator</h2>
<div class="bar">
  <button id="prevBtn">← Prev</button>
  <select id="frameSelect"></select>
  <button id="nextBtn">Next →</button>
  <span style="margin-left:8px;font-size:12px;color:#94a3b8">Class:</span>
  <span id="classButtons" style="display:flex;gap:4px"></span>
  <button id="clearBtn">Clear Frame</button>
  <button id="exportBtn" class="export">Export ground_truth_bbox.json</button>
</div>
<canvas id="canvas"></canvas>
<div class="meta" id="meta"></div>
<div class="boxes" id="boxList"></div>

<script>
const FRAMES = {data_json};
const CLASSES = {classes_json};
const COLORS = {{ person: '#34d399', car: '#38bdf8', truck: '#fb923c', van: '#facc15', motorcycle: '#c084fc', bicycle: '#f472b6' }};
let idx = 0;
let activeClass = 'car';
let annotations = {{}}; // frame_id -> [{{object_type, bbox:[x1,y1,x2,y2]}}]
let img = new Image();
let dragging = false, startX = 0, startY = 0, curX = 0, curY = 0;

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const sel = document.getElementById('frameSelect');
const meta = document.getElementById('meta');
const boxList = document.getElementById('boxList');

FRAMES.forEach((f, i) => {{
  const opt = document.createElement('option');
  opt.value = i;
  opt.textContent = `${{i+1}}/${{FRAMES.length}} — ${{f.frame_id}} (${{f.clip}})`;
  sel.appendChild(opt);
}});

const clsWrap = document.getElementById('classButtons');
CLASSES.forEach(c => {{
  const b = document.createElement('button');
  b.textContent = c;
  b.onclick = () => {{ activeClass = c; renderCls(); }};
  b.dataset.cls = c;
  clsWrap.appendChild(b);
}});
function renderCls() {{
  clsWrap.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.cls === activeClass));
}}
renderCls();

function loadFrame(i) {{
  idx = Math.max(0, Math.min(FRAMES.length - 1, i));
  sel.value = idx;
  img = new Image();
  img.onload = () => {{
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    redraw();
  }};
  img.src = FRAMES[idx].data_url;
}}

function redraw() {{
  const f = FRAMES[idx];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  const list = annotations[f.frame_id] || [];
  list.forEach((b, bi) => {{
    const [x1, y1, x2, y2] = b.bbox;
    ctx.strokeStyle = COLORS[b.object_type] || '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    ctx.fillStyle = COLORS[b.object_type] || '#fff';
    ctx.font = '13px monospace';
    ctx.fillText(`${{b.object_type}} #${{bi+1}}`, x1 + 2, Math.max(14, y1 - 4));
  }});
  if (dragging) {{
    ctx.strokeStyle = '#fde047';
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(Math.min(startX, curX), Math.min(startY, curY), Math.abs(curX - startX), Math.abs(curY - startY));
    ctx.setLineDash([]);
  }}
  const annotatedCount = Object.keys(annotations).length;
  meta.textContent = `Frame ${{f.frame_id}} (${{canvas.width}}x${{canvas.height}}) — ${{list.length}} box(es) | Total annotated frames: ${{annotatedCount}}/${{FRAMES.length}}. Click and drag to draw boxes.`;
  boxList.innerHTML = '';
  list.forEach((b, bi) => {{
    const span = document.createElement('span');
    span.className = 'tag';
    span.innerHTML = `${{b.object_type}} [${{b.bbox.map(v => Math.round(v)).join(', ')}}]`;
    const del = document.createElement('button');
    del.textContent = '×';
    del.onclick = () => {{ list.splice(bi, 1); redraw(); }};
    span.appendChild(del);
    boxList.appendChild(span);
  }});
}}

function toCanvasCoords(e) {{
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
}}

canvas.onmousedown = e => {{ [startX, startY] = toCanvasCoords(e); curX = startX; curY = startY; dragging = true; }};
canvas.onmousemove = e => {{ if (!dragging) return; [curX, curY] = toCanvasCoords(e); redraw(); }};
canvas.onmouseup = () => {{
  if (!dragging) return;
  dragging = false;
  const x1 = Math.min(startX, curX), y1 = Math.min(startY, curY), x2 = Math.max(startX, curX), y2 = Math.max(startY, curY);
  if (x2 - x1 >= 4 && y2 - y1 >= 4) {{
    const fid = FRAMES[idx].frame_id;
    if (!annotations[fid]) annotations[fid] = [];
    annotations[fid].push({{ object_type: activeClass, bbox: [Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2)] }});
  }}
  redraw();
}};

document.getElementById('prevBtn').onclick = () => loadFrame(idx - 1);
document.getElementById('nextBtn').onclick = () => loadFrame(idx + 1);
sel.onchange = () => loadFrame(Number(sel.value));
document.getElementById('clearBtn').onclick = () => {{ annotations[FRAMES[idx].frame_id] = []; redraw(); }};
document.getElementById('exportBtn').onclick = () => {{
  const out = {{
    note: 'Manual human ground-truth bounding boxes exported from annotate.html',
    frames: FRAMES.map(f => ({{
      scenario_id: f.scenario_id,
      frame_id: f.frame_id,
      boxes: Object.prototype.hasOwnProperty.call(annotations, f.frame_id) ? annotations[f.frame_id] : null
    }}))
  }};
  const blob = new Blob([JSON.stringify(out, null, 2)], {{ type: 'application/json' }});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ground_truth_bbox.json';
  a.click();
}};

loadFrame(0);
</script>
</body>
</html>
"""
    OUT_HTML.write_text(html, encoding="utf-8")
    print(f"Wrote self-contained annotator ({len(frame_entries)} frames) to {OUT_HTML}")
    return OUT_HTML


if __name__ == "__main__":
    build_annotator()
