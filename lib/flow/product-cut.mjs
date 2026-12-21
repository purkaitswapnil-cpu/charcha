// Deliberately separate from autopilot: no catalogue lottery, publishing or visual generation.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {ffmpeg, python} from '../paths.mjs';
import {getJob,jobOutDir} from './store.mjs';
import {checkMedia} from './reel-quality.mjs';
import {synthesizeHindiLines} from './tts.mjs';

const [id,...args]=process.argv.slice(2);
if (!/^flow-\d{8}-[a-f0-9]{6}$/.test(id||'')) throw Error('Usage: node lib/flow/product-cut.mjs JOB_ID [--photo file] [--clip file] [--voice]');
const job=getJob(id);
if (!job || job.kind!=='faceless') throw Error('Faceless job not found');
function option(key) {
  const i=args.indexOf(key);
  if(i<0) return null;
  if(!args[i+1] || args[i+1].startsWith('--')) throw Error(`Missing path for ${key}`);
  return path.resolve(args[i+1]);
}
const photo=option('--photo') || (args.includes('--inspect') ? job.productImagePath : null);
if(!photo || !fs.existsSync(photo)) throw Error('Supply --photo with one pressed flower pendant in frame.');
const clip=option('--clip');
const music=args.includes('--silent') ? null : (option('--music') || job.musicPath);
const root=jobOutDir(id);
const scriptPath=path.join(root,'product-copy.json');
const copy=[
  ['कभी किताब में फूल दबाया है?', 'Kabhi kitaab mein', 'phool dabaya hai?'],
  ['मुझे तो मेरा फूल सालों बाद मिला।', 'Mera phool', 'saalon baad mila.'],
  ['इस बार सोचा, फिर से क्यों छुपाऊँ?', 'Iss baar socha…', 'Phir kyun chhupaaun?'],
  ['बस, गले में पहन लिया।', 'Bas, gale mein', 'pehen liya.'],
].map(([lineHindi,top,bottom])=>({lineHindi,top,bottom}));
if (!fs.existsSync(scriptPath)) fs.writeFileSync(scriptPath,JSON.stringify(copy,null,2));
const lines=JSON.parse(fs.readFileSync(scriptPath,'utf8'));
if(!Array.isArray(lines)||lines.length!==4||lines.some(l=>['top','bottom','lineHindi'].some(k=>typeof l[k]!=='string'||!l[k].trim()))) throw Error('Expected four complete lines in '+scriptPath);
console.log('One pressed flower pendant required. Verify the source:',photo,'\nCopy:',scriptPath);
if (args.includes('--inspect')) process.exit(0);
const bin=ffmpeg();
if (!bin) throw Error('FFmpeg required');
if (clip) await checkMedia(clip,'video',3);
if (music) await checkMedia(music,'audio',12);
const out=fs.mkdtempSync(path.join(root,'product-cut-'));
const renderer=fileURLToPath(new URL('./product_cut.py',import.meta.url));
const manifest=path.join(out,'cut.json');
const config={photo,clip,music,lines,bin,out};
function render(...flags){
  fs.writeFileSync(manifest,JSON.stringify(config,null,2));
  execFileSync(python(),[renderer,manifest,...flags],{stdio:'inherit'});
}
render('--check');
if(args.includes('--voice')) {
  // Keep the reading continuous; request clear pauses for caption timing.
  process.env.FLOW_GEMINI_DIRECTION = 'Intimate conversational Hindi. Read only the four lines, with a half-second silent pause between paragraphs. No extra words.';
  const [voice]=await synthesizeHindiLines([{lineHindi:lines.map(l=>l.lineHindi).join('\n\n')}],path.join(out,'audio'),{providerOverride:'gemini',onProgress:console.log});
  config.voice=voice;
}
render();
console.log('Local draft only:',path.join(out,'reel.mp4'));
