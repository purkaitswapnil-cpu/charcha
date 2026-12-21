import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ffmpeg,python} from '../lib/paths.mjs';
import {checkMedia,publishHold} from '../lib/flow/reel-quality.mjs';
import {buildOfflineFacelessScript,checkStandaloneScriptRules,forkFacelessTake} from '../lib/flow/standalone.mjs';
import {createJob,getJob,updateJob} from '../lib/flow/store.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'quality-'));
process.env.FLOW_DATA_DIR=path.join(root,'data');
process.env.FLOW_OUT_DIR=path.join(root,'out');
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
test('opening is spoken; no invented chain or wrong product in a drop pendant',()=>{
  const s=buildOfflineFacelessScript({name:'Flower Drop Pendant', category:'Pendant'});
  assert.deepEqual(checkStandaloneScriptRules(s),[]);
  s.beats[1].captionTop='A new gold chain';
  s.hook='Unspoken hook';
  assert.ok(checkStandaloneScriptRules(s).length>=3);
});
test('retakes fork only the selected asset and preserve the original',()=>{
  const file=path.join(root,'fixture'); fs.writeFileSync(file,'fixture');
  const {id}=createJob({kind:'faceless',script:{title:'Rose'}});
  updateJob(id,{status:'qc_hold',previewOnly:true,renderOptions:{story:true,reveal:true,music:true},productImagePath:file,styledImagePath:file,reelPath:file,sceneFiles:{1:file,2:file,3:file},audioClips:[file,file,file,file],musicPath:file});
  const revised=forkFacelessTake(id,'story2');
  assert.deepEqual(revised.sceneFiles,{1:file,3:file});
  assert.equal(revised.musicPath,file);
  assert.equal(revised.previewOnly,true);
  const music=forkFacelessTake(id,'music');
  assert.equal(music.musicPath,null);
  assert.equal(music.renderOptions.reuse,false);
  assert.deepEqual(music.sceneFiles,getJob(id).sceneFiles);
  assert.equal(getJob(id).status,'qc_hold');
});
test('creative failure or preview tone blocks publication even with approval',()=>{
  const job={kind:'faceless',status:'final_approved',technicalQc:{passed:true}};
  assert.ok(publishHold({...job,previewOnly:true}));
  assert.ok(publishHold({...job,videoQc:{passed:false}}));
});
test('short and long footage maps forward; cuts follow nearby accents without clipping narration',()=>{
  execFileSync(python(),['-c',`from edit_timeline import plan,frame_index
for n in (96,192):
 for reveal in (False,True):
  idx=[frame_index(i/24,5,n,24,reveal) for i in range(120)]
  assert idx==sorted(idx) and idx[-1]==(n if reveal else min(n,120))-1 and idx[-3]<idx[-1]
starts,duration=plan([{}]*4,[4]*4,[4.875,9.875])
assert starts[1:3]==[4.875,9.875]
try: plan([{}]*4,[8]*4,[])
except ValueError: pass
else: raise AssertionError('truncation')`],{cwd:'lib/flow'});
});
test('reject landscape clips and preview-length music',async()=>{
 const file=path.join(root,'sample.mp4');
 execFileSync(ffmpeg(),['-v','error','-f','lavfi','-i','testsrc2=s=640x360:d=3','-f','lavfi','-i','sine=duration=3','-c:v','libx264',file]);
 await assert.rejects(checkMedia(file,'video',3),/9:16/);
 await assert.rejects(checkMedia(file,'audio',22),/at least/);
});

test('Telegram asks before a paid retake and does not generate on first tap', async()=>{
 const {buildHandlers}=await import('../lib/flow/daemon.mjs');
 const {id}=createJob({kind:'faceless',script:{title:'Draft'}});
 updateJob(id,{status:'qc_hold',renderOptions:{music:true}});
 let action;
 const handlers=buildHandlers({answerCallback:async()=>{},sendMessage:async(text,opts)=>{action=opts.reply_markup.inline_keyboard[0][0].callback_data;}});
 await handlers.onCallback({jobId:id,action:'ftry_music'});
 assert.equal(action,`fredo_music:${id}`);
 assert.equal(getJob(id).status,'qc_hold');
});

test('strict mode never silently estimates music credit cost',async()=>{
 const {reserveMusicTrack}=await import('../lib/flow/credits.mjs');
 await assert.rejects(reserveMusicTrack({getByText(){return {count:async()=>0}}},{},'music',{cfg:{flowCreditGate:'strict'}}),/Cannot verify/);
});

test('faceless_render fits slightly long narration via gentle atempo and loops 22s music cleanly',()=>{
 const renderDir=path.join(root,'long-render');
 fs.mkdirSync(renderDir,{recursive:true});
 const img=path.join(renderDir,'prod.png');
 execFileSync(python(),['-c',`from PIL import Image; Image.new('RGB',(720,720),(180,120,90)).save(${JSON.stringify(img)})`]);
 const clips=[];
 for(let i=0;i<4;i++){
  const wav=path.join(renderDir,`vo-${i}.wav`);
  execFileSync(ffmpeg(),['-v','error','-y','-f','lavfi','-i','sine=frequency=440:duration=6.35','-ar','24000','-ac','1',wav]);
  clips.push(wav);
 }
 const music=path.join(renderDir,'music22.wav');
 execFileSync(ffmpeg(),['-v','error','-y','-f','lavfi','-i','sine=frequency=220:duration=22','-ar','44100','-ac','2',music]);
 const manifest=path.join(renderDir,'manifest.json');
 fs.writeFileSync(manifest,JSON.stringify({
  outDir:renderDir,
  ffmpeg:ffmpeg(),
  style:'sunroom',
  title:'Pressed Flower',
  tagline:'Real petals in resin.',
  beats:[
   {durationSec:5,captionTop:'Line one',captionBottom:'Hook here',visualKind:'background'},
   {durationSec:5,captionTop:'Line two',captionBottom:'Stakes rise',visualKind:'background'},
   {durationSec:5,captionTop:'Line three',captionBottom:'The reveal',visualKind:'product'},
   {durationSec:5,captionTop:'Line four',captionBottom:'Punchline',visualKind:'styled'},
  ],
  audioClips:clips,
  backgroundImages:[],
  beatVideos:[],
  productImage:img,
  styledImage:img,
  musicPath:music,
 }));
 execFileSync(python(),['lib/flow/faceless_render.py',manifest],{timeout:90000});
 const timing=JSON.parse(fs.readFileSync(path.join(renderDir,'timing.json'),'utf8'));
 assert.ok(timing.seconds<=29,'rendered duration should fit within 29s');
 assert.ok(timing.voiceTempo>1.0 && timing.voiceTempo<=1.12,'should use gentle atempo <= 1.12x');
 assert.ok(fs.existsSync(path.join(renderDir,'reel.mp4')),'reel.mp4 should be produced');
});
