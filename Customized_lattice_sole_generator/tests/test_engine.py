from io import BytesIO
from pathlib import Path
import time
import numpy as np
import pytest
import trimesh
from fastapi.testclient import TestClient
from Customized_lattice_sole_generator.backend.engine import Parameters, parse_pressure, pressure_field, generate, load_mesh
from Customized_lattice_sole_generator.backend.app import app, jobs


def test_csv():
    xy, p = parse_pressure('x,y,z,kPa\n0,0,0,10\n10,0,0,20\n0,10,0,30\n0,0,0,30')
    assert len(xy)==3 and p[0]==20
    for text in ['0,0,0,1\n1,0,0,2\n2,0,0,3,bad', '0,0,0,-1\n1,0,0,2\n0,1,0,3', '0,0,0,1\n1,0,5,2\n0,1,0,3']:
        with pytest.raises(ValueError): parse_pressure(text)


def test_fields():
    p=Parameters(smoothing=0, cutoff=0,pressure_max=100)
    samples=parse_pressure('0,0,0,100\n20,0,0,100\n0,20,0,100')
    q=pressure_field(np.array([2.,40.]),np.array([2.,40.]),samples,p)
    assert q[0,0]==1 and q[1,1]==0
    p.offload=True;p.ulcer_x=2;p.ulcer_y=2
    assert pressure_field(np.array([2.,40.]),np.array([2.,40.]),samples,p)[0,0]==0
    p.offload=False;p.offset_x=10
    assert pressure_field(np.array([2.,12.]),np.array([2.]),samples,p)[0,0]==0
    p.mode='uniform';p.uniform=.3
    assert np.allclose(pressure_field(np.array([2.,12.]),np.array([2.]),None,p),.3)


@pytest.mark.parametrize('family', ['gyroid','diamond','primitive'])
def test_mesh(family):
    mesh=trimesh.creation.box([24,40,12])
    stl, meta=generate(mesh,None,Parameters(mode='uniform',family=family,resolution=1,thickness_min=2,thickness_max=2))
    output=trimesh.load(BytesIO(stl),file_type='stl')
    assert len(output.faces)>0 and output.is_watertight
    assert np.max(output.extents)<45 and meta['watertight']


def test_validation():
    with pytest.raises(ValueError): Parameters(cell_min=20,cell_max=10).validate()
    with pytest.raises(ValueError): Parameters(resolution=float('nan')).validate()
    with pytest.raises(ValueError): generate(trimesh.creation.box([500,500,30]),None,Parameters(resolution=.5))
    with pytest.raises(ValueError): load_mesh(trimesh.creation.box([.2,.3,.1]).export(file_type='stl'),'stl')


def test_api():
    jobs.clear()
    with TestClient(app) as c:
        assert c.get('/').status_code==200
        assert c.get('/frontend/app.js').status_code==200
        assert c.get('/api/health').status_code==200
        assert c.post('/api/jobs',data={'parameters':'{"resolution":0}'}).status_code==422
        assert c.post('/api/jobs',data={'parameters':'{}'},files={'sole':('x.exe',b'bad')}).status_code==422
        data=trimesh.creation.box([24,40,12]).export(file_type='stl')
        r=c.post('/api/jobs',data={'parameters':'{"mode":"uniform","thickness_min":2,"thickness_max":2}'},files={'sole':('sole.stl',data)})
        assert r.status_code==202
        key=r.json()['id']
        for _ in range(200):
            r=c.get('/api/jobs/'+key).json()
            if r['status'] in ('done','error'): break
            time.sleep(.1)
        assert r['status']=='done',r
        assert c.get('/api/jobs/'+key+'/mesh').status_code==200
        assert c.delete('/api/jobs/'+key).status_code==200
        assert c.get('/api/jobs/'+key).status_code==404
