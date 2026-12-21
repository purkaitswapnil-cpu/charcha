import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { ffmpeg } from '../paths.mjs';
const run = promisify(execFile);

export function copyIssues(script, hybrid=false) {
  const issues = [];
  const piece = script.jewellery || {};
  const facts = [piece.name, piece.category, piece.text, ...(piece.colours || [])].join(' ');
  const beats = script.beats;
  if (!hybrid && (beats.length !== 4 || beats[0]?.visualKind !== 'background' || beats[1]?.visualKind !== 'background' ||
      !['product', 'flow_reveal'].includes(beats[2]?.visualKind) || beats[3]?.visualKind !== 'styled')) {
    issues.push('Require exactly four beats: background, background, product, styled.');
  }
  for (const [i,b] of beats.entries()) {
    if (!b.lineHindi?.trim() || !b.captionTop?.trim() || !b.captionBottom?.trim()) issues.push(`Beat ${i+1}: missing narration or captions.`);
    if ([b.captionTop,b.captionBottom].some(t=>String(t).trim().split(/\s+/).length>6)) issues.push(`Beat ${i+1}: shorten captions.`);
    if (!hybrid && i<2 && !b.backgroundPrompt?.trim()) issues.push(`Beat ${i+1}: missing story shot.`);
  }
  if (!hybrid && beats[0]?.backgroundPrompt?.trim() === beats[1]?.backgroundPrompt?.trim()) issues.push('Use distinct setup shots.');
  if (script.hook !== beats[0]?.lineHindi) issues.push('The hook must be the first spoken line.');
  if (/\p{Script=Devanagari}/u.test([script.title,script.tagline,...beats.flatMap(b=>[b.captionTop,b.captionBottom])].join(' '))) issues.push('Use Latin lettering for titles and captions; keep spoken Hindi in Devanagari.');
  const copy = [script.title, script.caption, script.tagline, ...beats.flatMap(b=>[b.lineHindi,b.captionTop,b.captionBottom])].join(' ');
  for (const pattern of [/\bchains?\b|चेन/i,/\bcords?\b|डोरी/i,/\bgold\b|सोने की/i,/\bsilver\b|चाँदी/i,/\bearrings?\b|ईयररिंग|झुमक/i,/\bpendants?\b|पेंडेंट|लॉकेट/i,/\bnecklaces?\b|नेकलेस/i,/\bbracelets?\b|कंगन/i]) {
    const claim=copy.match(pattern);
    if (claim && !pattern.test(facts)) issues.push(`Unsupported catalogue detail: ${claim[0]}`);
  }
  if (/₹|waterproof|hypoallergenic|handmade|discount|% off/i.test(copy)) issues.push('Remove unverified sales or material claims.');
  return issues;
}

export async function checkMedia(file, type, minimum, bin = ffmpeg()) {
  if (!file || !bin) throw Error(`Missing ${type} file or FFmpeg`);
  const probe = path.join(path.dirname(bin), 'ffprobe'+path.extname(bin));
  const {stdout} = await run(probe,['-v','error','-show_streams','-show_format','-of','json',file],{timeout:15000});
  const info=JSON.parse(stdout);
  const stream=info.streams?.find(s=>s.codec_type===type);
  const seconds=Number(stream?.duration ?? info.format?.duration);
  if (!stream || !Number.isFinite(seconds) || seconds < minimum) throw Error(`Expected ${type} of at least ${minimum}s: ${path.basename(file)}`);
  if (type==='video' && (stream.width<360 || Math.abs(stream.width/stream.height-9/16)>.035 || stream.side_data_list?.some(s=>s.rotation%180))) throw Error(`Expected upright 9:16 footage, received ${stream.width}x${stream.height}. Check Flow orientation.`);
  const args=type==='video'?['-an','-vf','blackdetect=d=0.45:pix_th=0.08']:['-vn','-af','volumedetect'];
  const {stderr}=await run(bin,['-nostats','-hide_banner','-xerror','-i',file,...args,'-f','null','-'],{timeout:45000});
  if (/black_start:/.test(stderr)) throw Error('Black segment in source clip');
  if(type==='audio' && !(Number(stderr.match(/max_volume: ([-.\d]+)/)?.[1])>-65)) throw Error('Missing or silent audio');
  return seconds;
}

export function publishHold(job) {
  if (job.kind !== 'faceless') return '';
  if (!job.technicalQc?.passed) return 'Technical review did not pass';
  if (job.reviewRequired && !job.videoQc) return 'Creative review not complete';
  if (job.videoQc && !job.videoQc.passed) return 'Creative review did not pass';
  if (job.previewOnly) return 'Test tone is preview only';
  return '';
}

// Compare decoded samples, not delivery URLs, filenames or container metadata.
export async function ensureDistinctShots(files, bin=ffmpeg(), still=false) {
  if(files.length<2) return;
  const seen=[];
  for (const file of files) {
    const {stdout:sample}=await run(bin,['-v','error','-i',file,'-an','-vf',(still?'':'fps=4,')+'scale=24:40,format=rgb24','-frames:v',still?'1':'12','-f','rawvideo','-'],{encoding:'buffer',timeout:20000});
    if(!sample.length) throw Error('No frames to compare');
    for (const previous of seen) {
      if(previous.sample.length!==sample.length) continue;
      let delta=0;
      for(let i=0;i<sample.length;i++) delta+=Math.abs(sample[i]-previous.sample[i]);
      if(delta/sample.length<1.35) throw Error(`Duplicate footage: ${path.basename(previous.file)} and ${path.basename(file)}. Replace the repeated shot before rendering.`);
    }
    seen.push({file,sample});
  }
}
