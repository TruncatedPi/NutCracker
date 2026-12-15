# Soldier Nutcracker CAD — Parametric 3D Designer & 2D Fabrication Exporter

A self-contained, metric-first web application (HTML/CSS/JS + locally vendored Three.js) for designing and fabricating a heavy-duty, child-supervised-safe **Soldier Nutcracker** built from CNC plasma-cut steel, 304 stainless steel serrated jaw inserts, laser-cut & UV-printed 3 mm acrylic or birch plywood overlays, and standard 18-inch doll clothing.

**Live Interactive Designer (GitHub Pages):**  
https://truncatedpi.github.io/NutCracker/

---

## Features

- **Closed-Loop Steel Cassette:** Fixed upper/lower steel spines + 3 mm clevis cheek shrouds + pivoting Class 1 Lever 2 keep 100% of cracking loads inside the metal loop (zero tipping load on the base, zero stress on printed overlays).
- **Child-Safe Geometry & Live Validation:** Built-in mechanical hard-stop (`>= 10 mm` minimum jaw gap), full pivot/slot pinch shrouds, return spring anchor option, ergonomic grip-span checks (`35–95 mm`), and 18-inch doll chest fit check (`<= 285 mm`).
- **Configurable Base Name / Message Plate:** Defaults to `"Reya's Nutcracker"` with customizable title, optional subtitle, width/height (`mm`), plaque theme (`Royal Navy & Gold`, `Crimson & Gold`, `Evergreen & Gold`, `Warm Birch & Dark`), and lettering style (`Classic Serif`, `Clean Sans`, `Elegant Script`).
- **Design Toggles:**
  - **Overlay Material:** `3 mm Acrylic` (reverse-UV back-surface print) vs. `3 mm Plywood` (direct-UV front print) + toggleable chest tunic/belt panel for fabric doll clothes.
  - **Metal Stock Standard:** `Metric (3 mm + 6 mm, Ø8 mm pivot)` vs. `Imperial (1/8" + 1/4", 3/8" pivot)`.
- **Interactive 3D Viewport:** Live Squeeze Simulation (`0–100%` + Play/Pause), Exploded View, Cheek X-Ray, 18-inch Doll Clothing Envelope wireframe, and vivid printed graphics.
- **2D Fabrication Exports:**
  - **CNC Plasma (`.dxf`, ASCII R12, metric mm):** `CUT_OUTER`, `CUT_INNER` (with plasma dogbone corner relief), and `DRILL_PILOT` layers using strict `LINE`, `ARC`, and `CIRCLE` entities (no splines/Beziers).
  - **Photoshop 2-Layer Aligned PNGs (`360` or `720 DPI`):** Identical pixel dimensions and 4-corner registration fiducials (`Layer 1: Cut Outline` + `Layer 2: Print Artwork` with configurable bleed and zero cutlines).
  - **Layered Metric SVG:** Separate `print-artwork`, `cut-outline`, `score-engrave`, and `fiducials` groups with laser kerf compensation.
  - **Shop Packet & BOM:** Stock sheet requirements, cut list, hardware BOM, and step-by-step weld/assembly sequence.

---

## Running Locally

```bash
npm start
```

Then open `http://127.0.0.1:4173` in your browser.

### Running Unit Tests

```bash
npm test
```
