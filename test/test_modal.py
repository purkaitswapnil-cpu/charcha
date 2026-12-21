"""No Modal network or GPU access: exercise local CPU gate with fake shared store."""
import base64
from concurrent.futures import ThreadPoolExecutor
import os
import subprocess
import threading
import unittest
from unittest.mock import patch, Mock
from tools import modal_fallback as service


class Store(dict):
    lock = threading.Lock()

    def put(self, key, value, *, skip_if_exists):
        assert skip_if_exists
        with self.lock:
            if key in self:
                return False
            self[key] = value
            return True


class Gate(unittest.TestCase):
    def setUp(self):
        self.store = Store()
        self.ready = self.enterContext(patch.object(service,'ready',return_value=True))
        self.worker = service.generate
        self.generate = Mock()
        self.generate.spawn.return_value.object_id = 'fixture'
        self.enterContext(patch.multiple(service, ledger=self.store, generate=self.generate))
        self.enterContext(patch.dict(os.environ, INFERENCE_ENABLED='1', PROVIDER_LIMIT_CONFIRMED='yes',
                                     DAILY_STARTS='2', ALLOW_AV_PROBE='0', ENABLE_OMNI='0', OMNI_AV_VERIFIED='no'))
        self.payload = {'blocks': [{'type': 'text', 'text': 'नमस्ते'}], 'temperature': 0, 'model': service.QWEN}

    def submit(self, _=None):
        return service.inference.local(self.payload)

    def test_concurrency_and_restart(self):
        with ThreadPoolExecutor(8) as pool:
            results = list(pool.map(self.submit, range(16)))
        self.assertEqual(sum('ticket' in r for r in results), 2)
        self.assertEqual(self.generate.spawn.call_count, 2)
        with patch.object(service, 'ledger', Store(self.store)):
            self.assertEqual(self.submit(), {'error': 'budget'})
        self.assertTrue(service.reserve(self.store, 'tomorrow', 2, 'ticket'))

    def test_failed_spawn_is_charged_and_store_failure_closed(self):
        self.generate.spawn.side_effect = RuntimeError()
        for _ in range(2):
            self.assertEqual(self.submit(), {'error': 'unavailable'})
        self.assertEqual(self.submit(), {'error': 'budget'})
        with patch.object(self.store, 'put', side_effect=TimeoutError()):
            self.assertEqual(self.submit(), {'error': 'unavailable'})
        self.assertEqual(self.generate.spawn.call_count, 2)

    def test_limits_and_invalid_media(self):
        for key, value in [('PROVIDER_LIMIT_CONFIRMED',''),('INFERENCE_ENABLED','0'),
                           ('DAILY_STARTS','0'), ('DAILY_STARTS','1.2'), ('DAILY_STARTS','')]:
            with patch.dict(os.environ, {key:value}):
                self.assertIn('error', self.submit())
        self.payload['blocks'].append({'type':'image_url','image_url':{'url':'https://invalid.example'}})
        self.assertIn('error', self.submit())
        self.generate.spawn.assert_not_called()

    def test_av_requires_both_tracks_and_gates(self):
        def clip(audio):
            cmd = ['ffmpeg','-v','error','-f','lavfi','-i','color=red:d=1:s=64x64']
            if audio:
                cmd += ['-f','lavfi','-i','sine=duration=1','-c:a','aac']
            data = subprocess.check_output(cmd + ['-c:v','libx264','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])
            return {'type':'video_url','video_url':{'url':'data:video/mp4;base64,'+base64.b64encode(data).decode()}}
        self.payload['model'] = service.OMNI
        self.payload['blocks'] = [{'type':'text','text':'Review the attached full reel including audio'},clip(True)]
        self.assertIn('error', self.submit())
        with patch.dict(os.environ, ENABLE_OMNI='1', OMNI_AV_VERIFIED='yes'):
            self.assertIn('ticket', self.submit())
            body = service.completion(self.payload)
            self.assertTrue(body['mm_processor_kwargs']['use_audio_in_video'])
            self.assertEqual(body['messages'][-1]['content'], self.payload['blocks'])
            self.payload['blocks'][-1]=clip(False)
            self.assertIn('error', self.submit())
        self.generate.spawn.assert_called_once()

    def test_no_cold_gpu_or_duplicate_board(self):
        self.payload['board']='a'*64
        self.ready.return_value=False
        self.assertEqual(self.submit(),{'error':'weights'})
        self.assertFalse(self.store)
        self.ready.return_value=True
        with ThreadPoolExecutor(8) as pool:
            results=list(pool.map(self.submit,range(12)))
        self.assertEqual(sum('ticket' in r for r in results),1)
        self.generate.spawn.assert_called_once()
        self.assertEqual(service.inference.local({'op':'board-ready'}),{'protocol':1,'ready':True})
        self.assertEqual(sum(k.endswith(':0') for k in self.store),1)

    def test_session_reuses_worker_and_closes(self):
        import time
        from io import BytesIO
        import json
        with patch.object(service.subprocess,'Popen') as popen, patch.object(service,'mail') as mail, \
             patch.object(service.urllib.request,'urlopen') as http, patch.object(service,'receive') as recv:
            popen.return_value.poll.return_value=None
            http.side_effect=lambda req,timeout: BytesIO(json.dumps({'model':service.QWEN,'choices':[]}).encode())
            recv.side_effect=[self.payload]*4+[None]
            result=self.worker.local(self.payload,time.time()+600,'a'*48)
            self.assertTrue(result['closed'])
            popen.assert_called_once()
            self.assertIn(str(service.snapshot(service.QWEN)),popen.call_args.args[0])
            popen.return_value.terminate.assert_called_once()
            self.assertEqual(mail.put.call_count,5)
            self.assertEqual(http.call_count,6)
            recv.side_effect=service.Empty()
            self.assertEqual(self.worker.local(self.payload,time.time()+600,'a'*48),{'error':'idle'})
            self.assertEqual(popen.return_value.terminate.call_count,2)

    def test_weight_manifest_and_download_opt_in(self):
        import tempfile
        with self.assertRaises(ValueError):
            service.prepare_weights.local()
        with tempfile.TemporaryDirectory() as folder:
            d=service.Path(folder)
            files={'config.json':'{}','tokenizer_config.json':'{}','model.safetensors.index.json':'{"weight_map":{"layer":"part"}}','part':'test'}
            sizes={k:len(v) for k,v in files.items()}
            for name,text in files.items():
                (d/name).write_text(text)
            service.check_files(d,sizes)
            (d/'part').write_text('x')
            with self.assertRaises(ValueError):
                service.check_files(d,sizes)
            (d/'part').unlink()
            del sizes['part']
            with self.assertRaises(ValueError):
                service.check_files(d,sizes)

    def test_mail_roundtrip(self):
        import time
        from collections import defaultdict
        partitions=defaultdict(list)
        with patch.object(service,'mail') as mail:
            mail.put_many.side_effect=lambda chunks,partition,**kw: partitions[partition].extend(chunks)
            mail.get.side_effect=lambda partition,**kw: partitions[partition].pop(0)
            for turn,body in [(1,{'data':'a'*1500000}),(2,None)]:
                service.enqueue('a'*48,turn,body)
                self.assertEqual(service.receive('a'*48,turn,time.time()+60),body)

    def test_session_continuation_and_budget(self):
        self.payload['board']='c'*64
        ticket=self.submit()['ticket']
        with patch.object(service,'mail') as mail, patch.object(service.modal.FunctionCall,'from_id') as find:
            mail.get.return_value={'turn':0}
            self.assertEqual(service.inference.local({'ticket':ticket,'turn':0}),{'turn':0})
            req={'ticket':ticket,'turn':1,'next':self.payload}
            mail.get.return_value={'turn':1}
            self.assertEqual(service.inference.local(req),{'turn':1})
            self.assertEqual(service.inference.local(req),{'error':'duplicate'})
            find.return_value.get.return_value={'closed':True}
            self.assertTrue(service.inference.local({'ticket':ticket,'turn':2,'close':True,'next':None})['closed'])
            self.generate.spawn.assert_called_once()
        with patch.dict(os.environ,DAILY_STARTS='1'):
            self.payload['board']='d'*64
            self.assertEqual(self.submit(),{'error':'budget'})
            self.assertNotIn('board:'+'d'*64,self.store)
