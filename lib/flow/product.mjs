import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ffmpeg, python } from '../paths.mjs';
import { loadCatalog, pickJewellery, prepareProductImage } from './catalog.mjs';
import { lovedIds } from './shortlist.mjs';
import { createJob, readState, updateJob, writeState } from './store.mjs';
import { prepareHookOpener } from './hooks.mjs';
import { stitchClips } from './driver.mjs';

const run = promisify(execFile);
const styles = ['sunroom','nocturne','tide'];
export async function renderProduct({ productId, hookClipId, style }) {
  const { items } = await loadCatalog();
  const loved = lovedIds();
  const pool = items.filter(x => x.brand === 'winniee' && (productId ? x.id === productId : loved.includes(x.id)));
  const state = readState();
  const piece = pickJewellery(pool, { recentIds: state.recentProductIds, shortlistIds:loved });
  if (!piece) throw new Error('Select a product or shortlist at least one Winniee piece.');
  const item = pool.find(x => x.id === piece.id);
  const palette = `${item.name} ${item.colours.join(' ')}`.toLowerCase();
  const match = /blue|aqua|teal/.test(palette) ? 'tide' : /red|rose|pink|black/.test(palette) ? 'nocturne' : 'sunroom';
  const recent = state.recentStyles || [];
  if (!styles.includes(style)) style = [match,...styles].find(s => !recent.includes(s)) || match;
  const script = { title:piece.name, caption:`${piece.name} · Winniee | Design concept, not a stock listing.`, jewellery:piece, scenes:[] };
  const job = createJob({kind:'local', canon:false, script, hookClipId, scriptSource:'catalogue'});
  const {id, outDir} = job;
  updateJob(id,{ status:'rendering', style });
  try {
    const bin = ffmpeg();
    if (!bin) throw new Error('Install FFmpeg to render locally.');
    const opener = hookClipId && await prepareHookOpener(hookClipId,outDir);
    if (hookClipId && !opener) throw new Error('Selected opener is unavailable.');
    const productImagePath = await prepareProductImage(piece,outDir);
    for (const [key, kinds] of [['styled',['styled']], ['worn',['her-1','on-model']]]) {
      const p = item.photos.find(x => kinds.includes(x.kind));
      const src = p ? await prepareProductImage({photoSrc:p.src,photoUrl:p.url},path.join(outDir,key)) : productImagePath;
      fs.copyFileSync(src,path.join(outDir,key+'.png'));
    }
    fs.copyFileSync(productImagePath,path.join(outDir,'hero.png'));
    await run(python(),[fileURLToPath(new URL('./product.py',import.meta.url)),outDir,bin,style,piece.name,id],{windowsHide:true});
    const reelPath = path.join(outDir,'reel.mp4');
    const coverPath = path.join(outDir,'cover.jpg');
    if (opener) {
      const body = path.join(outDir,'body.mp4');
      fs.renameSync(reelPath,body);
      await stitchClips([opener.outPath,body],outDir);
    }
    writeState({recentStyles:[...recent,style].slice(-2)});
    return updateJob(id,{status:'stitched',productImagePath,reelPath,coverPath});
  } catch (error) {
    updateJob(id,{status:'failed',error:error.message});
    throw error;
  }
}
