# Customized Lattice Sole Generator — Handoff Spec

Written 2026-12-01 as a handoff from a Claude chat session to Claude Code.
**Read this whole file first, then read the reference nTop script (Section 2) yourself. Do not trust this spec over the source.**

---

## 1. Goal

Build an **online tool** (shareable link, no install) that turns a plantar-pressure map plus a sole/foot geometry into a **pressure-graded lattice sole** (printable STL). Designers and end users should be able to make their own customized lattice sole.

This is the author's (Lucius) thesis project: "Customized TPU Lattice-based Shoe Sole Design". The platform is a thesis contribution, so the engine must be reproducible and validated, not a black box.

Decisions already made with the author:
- **Online first**, downloadable package later (same codebase, wrapped with Docker or a desktop shell such as Tauri). Do not design anything that only works offline.
- **The lattice engine must NOT depend on nTop.** nTop cannot be used as a public server backend (licensing not confirmed, assume not allowed). nTop is the **reference/ground truth for validation only**.
- **IP:** the author does not want to publish the original nTop script. The core engine lives on a **server side**; the browser only gets UI and results. A static GitHub Pages site exposes all its code, so it can only host the front end.
- **Privacy:** plantar pressure data is personal/health-adjacent. Treat uploads as sensitive from day one (see Section 9).

## 2. Source material

| What | Where |
|---|---|
| Reference nTop script ("lattice sole with ulcer area") | `C:\Users\labadmin\Box\RA WORK\Thesis\Model & work Files\260805_customize lattice sole.ntop` |
| Example pressure map (already in nTop format) | `260805_b2_2_40_right_pressureMap_sensorPitch7p4mm_zero_bg_0-250_smoothed_sigma3mm.csv` (in `C:\Users\labadmin\Box\RA WORK\Other\261201_Shoe group_Aiden\`) |
| Raw-data converter (XSensor to nTop CSV) | `xsensor_to_ntop.py` (author's earlier script; ask the author where it lives) |
| A student group's slide (sandal) as a second test geometry | `C:\Users\labadmin\Box\RA WORK\Other\261201_Shoe group_Aiden\support files\` (`Dec 1 Final Slide.stl`, `best slide aiden.stl`, their nTop `Slide nTop_1.ntop`) |

**Do not copy the `.ntop` files or the pressure data into a git repo.** The target folder is inside a git repository (`rh763/LITTLE_TOOLS`); check whether it is public before committing anything from the engine. Add `*.ntop`, `data/` and uploaded files to `.gitignore`.

### How to read the `.ntop` file
It is a binary container with plain JSON blocks, not encrypted. Find `{"code"` for the node graph (`code[]`: nodes with `id`, `name`, `func`, `inputs[].instanceId`), then the next `[{"id"` block for leaf values. Parse with `json.JSONDecoder().raw_decode`.

Gotchas I hit:
- nTop stores **SI units: lengths in metres** (0.03 means 30 mm), angles in radians.
- An input with `instanceId` -1 or 0 is an open or default input. **I could not resolve some ramp output values and the unit cell of `periodic_lattice_body` this way.** Check them in nTop itself or ask the author. Marked "UNRESOLVED" below.
- Named variables (`core.var` nodes) carry the author's names; trace the graph from `final Sole` (id 2065) and `Lattice sole mesh` (id 1180).
- I read this by script only. I never opened the file in nTop.

## 3. What the nTop model does (as I read it)

All values below are from the parsed graph. Node ids in brackets.

### 3.1 Geometry and alignment
- Foot reference: `bare foot example.obj`, mirrored (multiply by -1), scaled (factor ~1.2 to 1.3), rotated (15 deg about Z), translated [Foot matched, 1121].
- Sole solid: a sole mesh mirrored, scaled by `Match scale factor` [2122], rotated by `Match Rotate Angle` = 5 deg about Z [2113], translated by `Match Move` = [40, 100, 0] mm [2126] [`Sole_solid_matched`, 239]. A separate `Sole_edge_matched` [2060] is the solid edge/rim shell.
- Purpose: the pressure map (foot frame) must be registered to the sole before use. **This registration step is the part a user tool must make interactive** (upload mesh, set scale, rotation, offset, mirror).

### 3.2 Pressure field
1. `field_from_point_map` [145] takes the CSV as a point cloud (X, Y, Z=0, value), interpolation mode enum 2. [`Plantar Scalar Field`, 1357]
2. `smoothen_field` [1356]: 5 mm, 2 iterations, restricted to the matched sole.
3. `Plantar ramped field` [1365]: ramp 1: input 0..264.64 maps to 0..100 (264.64 = max pressure in kPa of this dataset, so a normalisation). Ramp 2: input 3..100 maps to 0..100 (values under 3 are cut to 0).
4. **Ulcer area** [1369, 2007]: a cylinder [1690] (cylinder, `ulcer cylinder`) at a chosen location generates a "softness to subtract" field (ramp over distance, -20 mm to 0 range, 100 to 0). It is **subtracted** from the plantar ramped field [1470] and re-ramped 0..100 to give `field with ulcer` [1708]. Meaning: reduce stiffness/density under an ulcer so load is offloaded.
5. The field is 2D (Z = 0); it is applied through the full sole thickness.

### 3.3 Vertical (Z) base fields
`ver_base` [475] is a field that depends on height (`remap` with x/100, y/100, z, then squared). Three ramps of it:
- `vertical Field_1_thickness` [480]: ramp over 0..70 (units of the base field)
- `vertical Field_2_Size` [957]: ramp over 0..70
- `vertical Field_3_Ulcer` [1511]
Purpose: grade the lattice through the sole's thickness (e.g. denser or thicker near top/bottom). **UNRESOLVED:** the output values of these ramps were open inputs in my parse.

### 3.4 Lattice (final)
- `final field_thickness` [498] = `vertical Field_1_thickness` + smoothed ramp of `field with ulcer` (5 mm smoothing, within the sole). Controls **strut/wall thickness**.
- `final field_size` [911] = 1 mm x `Scalar Field_10` [575, ramp of `field with ulcer`] + `vertical Field_2_Size`. Controls **cell size**.
- `final cell map_size` [632]: `warp_cell_map` of a `rectangular_cell_map` (scaled 1.2x of the sole) with the size field applied in X and Y, divided by 1 mm, and the thickness field. This is nTop's way of making **spatially varying cell size**.
- `Lattice_9` [631] = `periodic_lattice_body` (cell map = [632], thickness = [498]). **UNRESOLVED:** the unit cell type (first input was open). Ask the author; it is probably a TPMS-like or strut unit cell.
- `lattice 2` [877] = intersect(`Lattice_9`, `Sole_solid_matched`).
- Other lattice variants exist in the file (`Lattice_1` infill volume lattice [282], `Lattice_5` Delaunay infill [357], `Lattice_7` surface-mesh lattice [416]). The final sole uses `lattice 2`.

### 3.5 Output
- `final Sole` [2065] = union(`Sole_edge_matched`, `lattice 2`).
- `implicit_to_mesh` [981, 2076] resolution ~0.1 mm (final) / ~0.8 mm (preview) and export to STL in mm [988, 2078].

### 3.6 FE simulation (not needed for MVP)
Static analysis: TPU 90A (SLS) E = 10 MPa, nu = 0.48, density 1140 kg/m3; PLA (FFF) E = 2.8 GPa, nu = 0.33, density 1250. Mesh ~0.3 mm, ground-plane restraint, force on the top. Skip in MVP. Keep material presets for a later phase.

## 4. Data formats and conventions

**Pressure CSV for nTop:** no header, 4 columns X, Y, Z, value; scientific notation with 12 to 18 decimals; CRLF line endings. Example data: 75,440 rows, ~0.494 mm grid, X from about -40.7 mm, Y up to about 114.7 mm, Z = 0, value 0 to 250 kPa (smoothed, sigma 3 mm, zero background).

**Raw XSensor:** 31 x 11 grid, sensel pitch 7.388 mm, right-foot mask of 235 sensels. X increases left to right across columns. Y: row 1 (forefoot) is maximum Y, row 31 (heel) is Y = 0. A 1 mm zero-valued border ring stops extrapolation outside the mask (nTop bleeds values otherwise).

**Foot axis:** foot length runs along **Y** in the pressure map. The student sandal STL has its long axis along **X** (X 572 to 862 mm, Y -575 to -456, Z 286 to 441), so registration needs a rotation.

## 5. Proposed architecture

- **Back end:** Python + FastAPI. numpy, scipy, scikit-image (marching cubes), trimesh. Runs on Render, Fly.io or Hugging Face Spaces for the prototype.
- **Front end:** static site (GitHub Pages is fine) with three.js for 3D preview. A 2D pressure-map viewer for registration.
- **Jobs:** generation takes seconds to minutes; use a job queue or at least async endpoints with polling, plus resolution caps.
- **Later:** Docker image for a local/offline version; optional Tauri/Electron wrapper.

## 6. Engine design (replace nTop)

Implement the lattice as an **implicit field**, then mesh it.

1. Load sole mesh to a signed distance (or occupancy) grid. Voxel size 0.3 mm for final, 1 mm for preview. Process in chunks to bound memory.
2. Register the pressure map to the sole (scale, rotation, offset, mirror), resample onto the grid in XY, extend through Z, apply 5 mm smoothing, and the normalise/ramp steps from 3.2 (parameters exposed).
3. Cell size field `c(x,y,z)` and thickness field `t(x,y,z)` from the pressure field (+ ulcer subtraction + vertical grading).
4. Lattice implicit: a TPMS (start with gyroid) with a spatially varying period. Use a **warped coordinate** (integrate the cell-size field to a phase field) rather than multiplying coordinates by a varying size, to avoid artefacts. Wall thickness from `t`. Intersect with the sole solid and union with the edge rim.
5. Marching cubes to mesh; clean-up (watertight check), export STL.
6. Second lattice family (Voronoi) is phase 2; the student group's file uses one (random points, 7 mm spacing, seed 12).

Direction of the mapping (**confirm with the author**): the nTop script's sign conventions mean I could not confirm whether higher pressure gives thicker or thinner struts. Do not assume; read the graph and test.

## 7. API sketch (MVP)

Inputs: sole mesh (STL/OBJ) · pressure map (nTop 4-column CSV, or raw XSensor grid + mask) · registration (scale, rotation about Z, offset, mirror) · pressure normalisation range and cut-off · thickness min/max · cell size min/max · smoothing radius · vertical grading preset · optional ulcer cylinder (centre, radius, depth) · resolution.
Outputs: preview mesh · final STL · a JSON of all parameters used (for reproducibility).
Also provide a **uniform-gradient mode** (no pressure data) so the same tool makes the "uniform graded lattice" comparison part.

## 8. Validation (thesis-relevant)

Generate the same sole from the same CSV in nTop and in the new engine. Compare: field values at sample points, local thickness and cell size, volume fraction, and overall mesh deviation. Keep these cases as automated tests. Report the differences honestly.

## 9. Risks and open questions

- **Colour printing** is requested by the student group (colour printer). STL carries no colour. Pressure-to-colour output needs a colour mesh format (3MF/OBJ/PLY with vertex colours). Ask the author which printer and format.
- **Printability:** 1.5 mm struts and 7 mm cells at reduced scale may not print on every printer.
- **Privacy:** uploads of pressure data and foot geometry; need retention limits, a privacy notice, no public sharing of uploads, and a check with the university about human-subject rules (IRB).
- **Licensing:** check nTop's licence terms before using it anywhere but locally.
- **UNRESOLVED items** from Section 3: ramp output values, unit-cell type, mapping sign, the sole mesh source file.
- **Cost/abuse:** cap resolution, file size and concurrency.

## 10. First steps for Claude Code

1. Read this spec, then parse the `.ntop` and write a short script that dumps the dependency tree for `final Sole`, `final field_thickness`, `final field_size`, so the unresolved items are listed explicitly. Ask the author about them.
2. Create the repo layout in this folder: `backend/`, `frontend/`, `tests/`, `docs/`.
3. Build a minimal pipeline on the example CSV and one sole mesh: CSV to field to gyroid to STL, with a three.js preview.
4. Add the registration UI and the uniform-gradient mode.
5. Add the validation harness against nTop outputs.
