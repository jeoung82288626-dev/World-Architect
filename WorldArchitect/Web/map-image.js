import { loadImage } from './store.js';

const maxReadAhead=48*1024*1024;

export function canWarmMap(file) {
  return file && file.type!=='image/gif' && file.size<=maxReadAhead;
}

// Geometry always uses the source dimensions, even when the preview is rounded.
export function previewSize(width,height) {
  const side=Math.max(width,height);
  if (side<=3072) return null;
  return [width,height].map(x=>Math.max(1,Math.round(x*2048/side)));
}

async function scaledJpeg(job,width,height,data) {
  const bytes=await data;
  if (job.disposed || !bytes) return null;
  const decoder=new ImageDecoder({data:bytes,type:'image/jpeg',transfer:[bytes],
    desiredWidth:width,desiredHeight:height});
  let frame;
  try {
    job.decoder=decoder;
    frame=(await decoder.decode()).image;
    // Some decoders return a different scale or keep EXIF transforms separate.
    if (frame.rotation || frame.flip || frame.displayWidth!==width || frame.displayHeight!==height)
      return null;
    return await createImageBitmap(frame);
  } finally {
    frame?.close();
    if (!job.disposed) decoder.close();
    job.decoder=null;
  }
}

async function readMap(job) {
  const file=job.file;
  // Read large JPEG bytes concurrently with the browser's dimension check.
  const jpeg=file.type==='image/jpeg' && file.size<=maxReadAhead && globalThis.ImageDecoder;
  const data=jpeg && file.size>=1024*1024 ? file.arrayBuffer().catch(()=>null) : null;
  const image=await loadImage(file);
  if (job.disposed) return null;
  const size=previewSize(image.naturalWidth,image.naturalHeight);
  let preview=null;
  if (size && file.type!=='image/gif') {
    // JPEG can be decoded directly at a reduced scale, without first rasterising
    // a full 8K surface on the UI thread. Other formats use browser resizing.
    const [width,height]=size;
    if (jpeg) {
      try { preview=await scaledJpeg(job,width,height,data || file.arrayBuffer()); } catch { /* Browser fallback below. */ }
    }
    if (!preview && !job.disposed) {
      try {
        preview=await createImageBitmap(file,{resizeWidth:width,resizeHeight:height,resizeQuality:'low'});
      } catch { /* The original remains usable if preview decoding is unavailable. */ }
    }
  } else if (file.type!=='image/gif') {
    try { await image.decode(); } catch { /* Use the loaded image. */ }
  }
  if (job.disposed) {
    preview?.close();
    return null;
  }
  job.preview=preview;
  job.reusable=canWarmMap(file) && Boolean(preview || image.naturalWidth*image.naturalHeight<=2048*2048);
  return {image,preview};
}

function start(file) {
  const job={file,dispose() {
    if (this.disposed) return;
    this.disposed=true;
    this.decoder?.close();
    this.preview?.close();
  }};
  job.ready=readMap(job);
  return job;
}

// Only one speculative read. Transfer it to the atlas by Blob identity, never by
// world ID or file name: covers, replacements, eras and region maps may differ.
let pending=null;
export function warmMap(file) {
  if (pending?.file!==file) {
    clearWarmMap();
    if (file) {
      const job=pending=start(file);
      job.ready.catch(()=>{ if (pending===job) clearWarmMap(); });
    }
  }
  return pending?.ready;
}

function clearWarmMap() {
  pending?.dispose();
  pending=null;
}

// Keep one recently drawn map while visiting the notebook or a region.
// Only reuse the very same immutable Blob. A full-size zoom must not pin
// a decoded 8K image in the background. Never write a cache to the library.
let recent=null, expiry;
export function clearRecentMap() {
  clearTimeout(expiry);
  recent?.dispose();
  recent=null;
}

export function returnMap(job) {
  if (!job) return;
  if (!job.reusable || job.usedFullSize || job.disposed) {
    job.dispose();
    return;
  }
  clearRecentMap();
  recent=job;
  expiry=setTimeout(clearRecentMap,60000);
}

export function takeMap(file) {
  if (recent?.file===file) {
    clearWarmMap();
    clearTimeout(expiry);
    const job=recent;
    recent=null;
    return job;
  }
  if (pending?.file===file) {
    const job=pending;
    pending=null;
    return job;
  }
  clearWarmMap();
  return start(file);
}
