# Customized Lattice Sole Generator - research MVP

An independent server-side implicit sheet-TPMS generator with a Three.js browser UI matching the read-only Voronoi tool: white/gray ground, black section tabs, yellow actions, PT Sans / IBM Plex Mono, left controls and right 3D viewport.

## Run / deploy

From the repository root (Python 3.11+):

- `python -m venv Customized_lattice_sole_generator/.venv`
- `Customized_lattice_sole_generator/.venv/bin/pip install -r Customized_lattice_sole_generator/backend/requirements.txt`
- `Customized_lattice_sole_generator/.venv/bin/uvicorn Customized_lattice_sole_generator.backend.app:app --host 0.0.0.0 --port 8000 --workers 1 --no-access-log`
- Open `http://localhost:8000`.
- Tests: `Customized_lattice_sole_generator/.venv/bin/python -m pytest Customized_lattice_sole_generator/tests -q`.

Deploy that same command on a Python service behind HTTPS; use one worker, at least 2 GB memory (4 GB recommended), reverse-proxy request limits, request timeout and external rate limiting. The service serves the UI and API on one origin. Three.js and fonts require access to jsDelivr and Google Fonts. No nTop runtime/license dependency.

GitHub Pages can host `Customized_lattice_sole_generator/index.html` as a frontend only. Enter the HTTPS engine URL and connect. `SOLE_ALLOWED_ORIGINS` is a comma-separated allowlist, default `https://rh763.github.io`; configure it for other frontends. **No live engine deployment is included in the repository changes.**

## Scan page (`scan.html`)

Runs in the browser. The foot leans 3 deg forward by default (Pitch -3) in every preview and in the cut. One foot surface trims both 260805 solids: the sole, which is filled with lattice, and the sole shell, which stays solid together with both ears. The sole is opaque, grey before the cut and cyan after it, with the shell in a darker tone. Foot opacity is 0, 50 or 100%. The pressure map is registered to the foot and draped on the sole. The lattice is generated on entering the Lattice step; press Generate lattice after changing settings. The limitations below describe the server engine in `index.html`.

## Inputs / outputs

Closed STL/OBJ soles in mm, 2-500 mm dimensions, up to 500k input triangles and 25 MB per upload. No sole upload uses the low-resolution matched reference sole (not the high-resolution nTop implicit body). Pressure CSV: optional single header; numeric x,y,z,kPa; planar XY; 3-100k rows. No CSV uses a synthetic pressure map, not participant data. XSensor summary-only files are rejected rather than interpreted as pressure samples.

Registration transforms pressure points (mirror X -> rotate/scale around world origin -> XY translation). Orange-to-red raw point overlay supports top-view alignment; it is not the smoothed output field. Uniform comparison mode, normalization/cutoff/smoothing, Gyroid/Diamond/Primitive sheets, period and wall ranges, bottom wall addition, regenerated rim, radial offloading, adjustable 0.5-3 mm voxel resolution and optional face reduction are available. Mesh generation is explicit, not live after each edit.

Outputs: STL in mm and JSON containing parameters, engine version, source type, triangles, watertight flag, connected-component count and warnings. Output components are voxel-based, not a full mesh connectivity / fabrication certificate. Smaller resolution can exceed the 8M sample cap; increase mm to continue. Simplification can remove small features: re-check topology and walls.

## Honest limitations / validation

This is **not an exact nTop replica or a medical device**. Linear scattered interpolation with zero outside the convex hull, Gaussian smoothing, integrated reciprocal-period phases, first-order TPMS distance estimates, linear bottom wall grading, voxelized sole boundary, reconstructed rim and radial offloading differ from the reference. Integrated phase is continuous but is not an isotropic calibrated nTop Warp Cell Map. A disconnected result is possible. No FE, clinical, pressure redistribution or mechanical validation is claimed. The original nTop shell is not reconstructed; the foot is not used in generation. A fine fabrication resolution such as 0.3 mm requires a later chunked engine; this bounded MVP does not expose an unsafe setting.

Use nTop exported field probes / final sole STL for later numerical comparison. Current tests establish format validation, monotonic mapping, approximate geometry, job lifecycle and STL creation - not equivalence to nTop. Inspect all exported meshes in your modeling tool/slicer, especially thin walls, components and watertightness, before fabrication.

## Privacy / operations

Uploads and results are held in RAM only, never written to disk. One generation at a time, up to four retained jobs. Tokens are random bearer secrets, not user authentication. Results expire 15 minutes after completion and are purged on subsequent API calls; idle processes may retain RAM until the next call or shutdown. Delete removes completed jobs immediately. Browser inputs remain until reload. Host/proxy logs and process memory are deployment responsibilities: disable access logging, use HTTPS, authentication/rate limiting and approved infrastructure before handling sensitive participant data. CORS is not authentication. A public unauthenticated service is for synthetic/non-identifiable demonstrations only.

The existing `.ntop`, pressure references and analysis files were already in this repository; the API exposes only a reference sole, not embedded pressure/foot files. Public-repo engine source is visible even though calculation is server-side. Deploy from a private repository if source secrecy is required; no original nTop graph is served by this API.

## Browser engine checks

Run from this folder with `node --experimental-default-type=module tests/scan.mjs` and `tests/photo.mjs`. The scan test measures wall thickness, sole surface error and closed edges of the local lattice.
