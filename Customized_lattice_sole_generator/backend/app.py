"""Single-process MVP service. Jobs stay in RAM and expire after 15 minutes."""
import os
import json
import secrets
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import Response, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from .engine import Parameters, load_mesh, parse_pressure, generate

ROOT = Path(__file__).resolve().parents[1]
app = FastAPI(title='Customized Lattice Sole Generator')
# Explicit origins only; no wildcard upload access.
origins = [s.strip() for s in os.getenv('SOLE_ALLOWED_ORIGINS', 'https://rh763.github.io').split(',') if s.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=['GET', 'POST', 'DELETE'], allow_headers=['Content-Type'])
executor = ThreadPoolExecutor(max_workers=1)
jobs = {}
TTL = 900
MAX_UPLOAD = 25 * 1024 * 1024
REFERENCE = next((p for p in (ROOT / 'resources' / d / 'sole_remeshed_main407_5mm.stl' for d in ('sole solid model', 'local_analysis/reference_geometry')) if p.exists()), ROOT / 'resources/sole solid model/sole_remeshed_main407_5mm.stl')


def purge():
    now = time.monotonic()
    for key in list(jobs):
        if jobs[key]['expires'] < now and jobs[key]['status'] not in ('queued', 'running'):
            del jobs[key]


async def read_limited(upload):
    data = await upload.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD: raise HTTPException(413, 'Maximum upload size is 25 MB per file')
    return data


def work(key, sole_data, extension, pressure_text, parameters):
    jobs[key]['status'] = 'running'
    try:
        mesh = load_mesh(sole_data, extension)
        samples = parse_pressure(pressure_text) if pressure_text else None
        stl, metadata = generate(mesh, samples, parameters)
        jobs[key].update(status='done', stl=stl, metadata=metadata)
    except Exception as exc:
        jobs[key].update(status='error', error=str(exc)[:500])
    finally:
        jobs[key]['expires'] = time.monotonic() + TTL


@app.get('/api/health')
def health(): return {'status': 'ok', 'engine': 'sole-tpms-mvp-1'}


@app.get('/api/reference')
def reference(): return FileResponse(REFERENCE, media_type='application/octet-stream')


@app.post('/api/jobs', status_code=202)
async def create_job(parameters: str = Form(...), sole: UploadFile | None = File(None), pressure: UploadFile | None = File(None)):
    purge()
    if any(j['status'] in ('queued', 'running') for j in jobs.values()) or len(jobs) >= 4:
        raise HTTPException(429, 'Service busy; retry after the active job finishes or expired results are cleared')
    try:
        if len(parameters) > 8192: raise ValueError('Parameters too large')
        p = Parameters(**json.loads(parameters)); p.validate()
    except (ValueError, TypeError) as exc: raise HTTPException(422, str(exc)) from exc
    extension = Path(sole.filename or '').suffix.lower().lstrip('.') if sole else 'stl'
    if extension not in ('stl', 'obj'): raise HTTPException(422, 'Sole must be STL or OBJ')
    sole_data = await read_limited(sole) if sole else REFERENCE.read_bytes()
    try: pressure_text = (await read_limited(pressure)).decode('utf-8-sig') if pressure else None
    except UnicodeDecodeError as exc: raise HTTPException(422, 'CSV must be UTF-8') from exc
    # Recheck after asynchronous reads: only one calculation is accepted at a time.
    if any(j['status'] in ('queued', 'running') for j in jobs.values()): raise HTTPException(429, 'Service busy')
    key = secrets.token_urlsafe(24)
    jobs[key] = {'status': 'queued', 'expires': time.monotonic()+TTL}
    executor.submit(work, key, sole_data, extension, pressure_text, p)
    return {'id': key}


def get_job(key):
    purge()
    if key not in jobs: raise HTTPException(404, 'Job missing or expired')
    return jobs[key]


@app.get('/api/jobs/{key}')
def status(key: str):
    job = get_job(key)
    return {k: v for k, v in job.items() if k in ('status', 'error', 'metadata')}


@app.get('/api/jobs/{key}/mesh')
def mesh_result(key: str):
    job = get_job(key)
    if job['status'] != 'done': raise HTTPException(409, 'Mesh not ready')
    return Response(job['stl'], media_type='application/octet-stream', headers={'Content-Disposition': 'attachment; filename="lattice-sole.stl"', 'Cache-Control': 'no-store'})


@app.delete('/api/jobs/{key}')
def delete_job(key: str):
    job = get_job(key)
    if job['status'] in ('queued', 'running'): raise HTTPException(409, 'Wait for calculation to finish')
    del jobs[key]
    return {'deleted': True}


@app.middleware('http')
async def private_results(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith('/api/jobs'): response.headers['Cache-Control'] = 'no-store'
    return response


@app.get('/')
@app.get('/scan.html')
def index(): return FileResponse(ROOT / 'scan.html')

app.mount('/scan', StaticFiles(directory=ROOT / 'scan'), name='scan')
app.mount('/resources/local_analysis/reference_geometry', StaticFiles(directory=ROOT / 'resources/local_analysis/reference_geometry'), name='geometry')

# Named soles only: foot scans and the nTop file in resources/ are not served.
SOLES = ('260805_Sole.stl', '260805_Sole Shell.stl', '270101_Sole.stl', REFERENCE.name)


@app.get('/resources/sole solid model/{name}')
def sole_model(name: str):
    path = ROOT / 'resources/sole solid model' / name
    if name not in SOLES or not path.exists(): raise HTTPException(404, 'Not available')
    return FileResponse(path, media_type='application/octet-stream')


app.mount('/frontend', StaticFiles(directory=ROOT / 'frontend'), name='frontend')
