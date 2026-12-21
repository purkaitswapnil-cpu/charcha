"""No model, GPU, network or owner data. All fixture output is temporary."""
import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

root = Path(__file__).parent
nb = json.loads((root/'Winniee.ipynb').read_text())
assert nb['nbformat'] == 4 and len({c['id'] for c in nb['cells']}) == len(nb['cells'])
ns = {}
for cell in nb['cells']:
    if cell['cell_type']=='code':
        assert not cell['outputs'] and cell['execution_count'] is None
        exec(compile(''.join(cell['source']), cell['id'], 'exec'), ns)

def rejects(fn, error=ValueError):
    try:
        fn()
    except error:
        return
    raise AssertionError('did not reject')

with TemporaryDirectory() as folder:
    d = Path(folder)
    ns.update(DATA=d, OUT=d, KEY=d/'private-key.json', FILLED=d/'filled.csv')
    m = json.loads((root/'manifest.json').read_text())
    m['catalogue']=[dict(id='piece01',facts='synthetic item',photos=['piece01.jpg'])]
    ns['save'](d/'manifest.json',m)
    photo = d/'piece01.jpg'
    photo.write_bytes(b'fixture hash only')
    protocol, fp = ns['prepare']()
    assert len(protocol['cases'])==5 and set(protocol['clips'].values())=={'unavailable'}
    rejects(lambda: ns['generate'](protocol,fp,{}), PermissionError)
    def unsupported(info):
        raise ns['Unsupported']('fixture')
    ns.update(AUTHORIZE_GPU=True, CANDIDATE='omni',preflight=unsupported)
    ns['generate'](protocol,fp,{})
    for name in ['9b','35b','35b-fp8']:
        rows = {}
        for cid in protocol['cases']:
            raw = json.dumps(dict(title='<test>', beats=[dict(lineHindi='यह केवल एक परीक्षण है इसे अंक न दें',visualKind='product',action='fixture',seconds=5)]*4))
            if name=='9b' and cid.endswith('memory'):
                raw = '{}'
            board, error = ns['parse'](raw,cid)
            rows[cid]=dict(raw=raw,valid=bool(board),error=error,seconds=7,tokens=123,peak_gib=2,attempt=1,first_after_load=not rows,
                warm=[dict(seconds=x,peak_gib=3,valid=True) for x in (4,6)])
        ns['save'](d/f'run-{name}.json', dict(candidate=name, fingerprint=fp, rows=rows, attempts=[dict(status='complete',load_s=15,load_peak_gib=4,gpu='fixture')]))
    photo.write_bytes(b'changed')
    rejects(lambda: ns['read_runs'](ns['prepare']()[1]))
    runs = ns['read_runs'](fp)
    ns['blind'](protocol,runs)
    with ZipFile(d/'review.zip') as z:
        assert set(z.namelist())=={'ratings.csv','compare.html'}
        page=z.read('compare.html').decode()
        assert 'Qwen' not in page and 'Nemotron' not in page and '&lt;test&gt;' in page
    reveal=lambda:ns['reveal'](protocol,runs)
    rejects(reveal,PermissionError)
    ratings=list(csv.DictReader((d/'ratings.csv').read_text(encoding='utf-8-sig').splitlines()))
    assert len(ratings)==14 and all(not r['overall'] for r in ratings)
    ns['HUMAN_REVIEW_COMPLETE']=True
    for r in ratings:
        r.update(dict.fromkeys(ns['axes'],1),overall=0,decision='reject',note='fixture only')
    def fill(rows):
        ns['table']('filled.csv',ratings[0].keys(),rows)
    fill(ratings[:-1]); rejects(reveal)
    fill(ratings+[ratings[0]]); rejects(reveal)
    ratings[0]['overall']='nan'; fill(ratings); rejects(reveal)
    ratings[0]['overall']=0; fill(ratings); reveal()
    assert all(r['median_est_warm_board_usd'] is None for r in json.loads((d/'results.json').read_text())['summary'])
    ns['RATE_NOTES']='synthetic fixture only'
    for invalid in (-1,0,float('nan'),True):
        ns['USD_PER_GPU_HOUR']={'fixture':invalid}
        rejects(reveal)
    ns['USD_PER_GPU_HOUR']={'fixture':3.6}
    reveal()
    with ZipFile(d/'results.zip') as z:
        results=json.loads(z.read('results.json'))
        assert len(results['records'])==25
        assert [r['paired_reviews'] for r in results['summary']]==[4,0,5,5,0]
        assert [r['status'] for r in results['summary']]==['complete','not run','complete','complete','unsupported']
        assert sum('human_overall' in r for r in results['records'])==14
        assert len(list(csv.DictReader(z.read('records.csv').decode('utf-8-sig').splitlines())))==25
        assert {'attempts.csv','vs-baseline.csv'} <= set(z.namelist())
        first = results['summary'][0]
        assert (first['median_warm_s'], first['median_load_s'], first['peak_gib'])==(5,15,4)
        assert first['median_est_warm_board_usd']==0.005 and first['median_est_load_plus_board_usd']==0.02
        assert first['priced_cases']==4 and first['mean_claim_discipline']==1
        assert results['vs_baseline'][0]['common_cases']==5 and results['vs_baseline'][1]['priced_cases']==4
        assert not results['summary'][-1]['priced_cases']
    ns.update(MODE='demo')
    exec(''.join(nb['cells'][-1]['source']),ns)
    assert ns['timing'](dict(valid=True,warm=[]),dict(gpu='fixture',load_s=15),2)['est_warm_board_usd'] is None
    ns.update(WEIGHTS=d,CANDIDATE='35b-fp8')
    rejects(lambda:ns['check_snapshot']({},'fp8'),ns['Unsupported'])
    for file in ['tokenizer_config.json','preprocessor_config.json','tokenizer.json']:
        ns['save'](d/file,{})
    ns['save'](d/'config.json',dict(quantization_config=dict(quant_method='fp8',weight_block_size=[128,128])))
    ns['save'](d/'model.safetensors.index.json',dict(weight_map={'a':'a.safetensors'}))
    rejects(lambda:ns['check_snapshot']({},'fp8'),ns['Unsupported'])
    header=b'{"a":{"data_offsets":[0,3]}}'
    (d/'a.safetensors').write_bytes(len(header).to_bytes(8,'little')+header+b'abc')
    ns['check_snapshot']({},'fp8')
    rejects(lambda:ns['check_snapshot']({},'bf16'),ns['Unsupported'])
    (d/'a.safetensors').write_bytes(len(header).to_bytes(8,'little')+header+b'ab')
    rejects(lambda:ns['check_snapshot']({},'fp8'),ns['Unsupported'])

    # Exercise generation/checkpoint control flow only; no torch, GPU, weights or inference.
    from unittest.mock import Mock
    cuda=Mock(max_memory_allocated=Mock(return_value=2**30))
    fake=Mock(cuda=cuda)
    calls=[]
    def simulate(*args):
        calls.append(1)
        return (raw if len(calls)%3==1 else '{}',123)
    ns.update(preflight=lambda i:fake,load=lambda *_:(None,None),infer=simulate)
    ns['generate'](protocol,fp,{})
    measured=json.loads((d/'run-35b-fp8.json').read_text())
    assert len(calls)==15 and measured['attempts'][0]['status']=='complete'
    assert all(row['raw']==raw and len(row['warm'])==2 and not row['warm'][0]['valid'] for row in measured['rows'].values())
    ns['generate'](protocol,fp,{'35b-fp8':measured})
    assert len(calls)==15
    ns['infer']=Mock(side_effect=RuntimeError('synthetic failure'))
    ns['generate'](protocol,fp,{})
    failed=json.loads((d/'run-35b-fp8.json').read_text())
    assert not failed['rows'] and failed['attempts'][0]['status']=='error'
print('Offline comparison and export passed; synthetic fixtures only')
