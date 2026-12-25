import { loadImage } from './store.js';
import { check } from './ai-index.js';

const bad='그림을 열 수 없습니다. Codex가 생성한 PNG, JPEG 또는 WebP 원본인지 확인하세요.';
const MiB=1024*1024;

// Read the size before invoking the renderer. The decoder must also accept
// the actual bytes. Animated images are not a supported illustration format.
export function dimensions(buffer,mime) {
  const view=new DataView(buffer),length=buffer.byteLength;
  check(length>=24 && length<=16*MiB,bad);
  const u8=i=>view.getUint8(i),be=i=>view.getUint16(i),le=i=>view.getUint16(i,true);
  const word=i=>String.fromCharCode(u8(i),u8(i+1),u8(i+2),u8(i+3));
  if (mime==='image/png' && view.getUint32(0)===0x89504e47 && view.getUint32(4)===0x0d0a1a0a && word(12)==='IHDR') {
    for (let p=8;p+12<=length;p+=12+view.getUint32(p)) {
      const tag=word(p+4);
      check(tag!=='acTL',bad);
      if (tag==='IDAT') return [view.getUint32(16),view.getUint32(20)];
    }
  }
  if (mime==='image/jpeg' && be(0)===0xffd8) {
    for (let p=2;p+9<length;) {
      check(u8(p++)===255,bad);
      while (p<length && u8(p)===255) p++;
      check(p+8<length,bad);
      const marker=u8(p++),size=be(p);
      check(size>=2 && p+size<=length,bad);
      if ([0xc0,0xc1,0xc2].includes(marker)) return [be(p+5),be(p+3)];
      if (marker===0xda || marker===0xd9) break;
      p+=size;
    }
  }
  if (mime==='image/webp' && length>=30 && word(0)==='RIFF' && word(8)==='WEBP') {
    switch (word(12)) {
      case 'VP8 ': return [le(26)&16383,le(28)&16383];
      case 'VP8L': return [(le(21)&16383)+1,(view.getUint32(21,true)>>>14&16383)+1];
      case 'VP8X':
        check(!(u8(20)&2),bad);
        return [le(24)+u8(26)*65536+1,le(27)+u8(29)*65536+1];
    }
  }
  throw new Error(bad);
}

export function imageChannel(bridge) {
  let transfer;
  function stop(message='그림 전송이 취소되었습니다.') {
    if (!transfer) return;
    clearTimeout(transfer.timer);
    transfer.reject(new Error(message));
    transfer=null;
  }
  bridge?.addEventListener('sharedbufferreceived',event=>{
    const meta=event.additionalData;
    if (meta?.type!=='wa-art') return;
    const buffer=event.getBuffer();
    try {
      if (!transfer || transfer.id!==meta.id) return;
      const {files,count}=transfer;
      const [width,height]=dimensions(buffer,meta.mime);
      const i=meta.index;
      check(Number.isInteger(i) && i>=0 && i<count && !files[i],bad);
      transfer.size+=buffer.byteLength;
      transfer.pixels+=width*height;
      check(width>0 && height>0 && width<=8192 && height<=8192 && width*height<=32000000 &&
        transfer.pixels<=48000000 && transfer.size<=32*MiB,'시안 크기를 줄여 주세요. 장당 최대 3,200만 화소, 전체 4,800만 화소입니다.');
      files[i]=new Blob([buffer],{type:meta.mime});
      if (files.filter(Boolean).length===count) {
        clearTimeout(transfer.timer);
        transfer.resolve(files);
        transfer=null;
      }
    } catch (err) { stop(err.message); }
    finally { bridge.releaseBuffer(buffer); }
  });
  async function receive(id,batch) {
    check(!transfer,'다른 시안을 받고 있습니다.');
    const files=await new Promise((resolve,reject)=>{
      transfer={id,files:[],count:batch.variants.length,resolve,reject,size:0,pixels:0,
        timer:setTimeout(()=>stop('그림 전송 시간이 초과되었습니다. 다시 보내세요.'),28000)};
      bridge.postMessage('ai:art:'+id);
    });
    for (const [i,image] of files.entries()) {
      const decoded=await loadImage(image);
      const width=decoded.naturalWidth,height=decoded.naturalHeight;
      check(width && height && width*height<=32000000,bad);
      Object.assign(batch.variants[i],{image,width,height});
      decoded.removeAttribute('src');
    }
  }
  return {receive,stop,failed:id=>{
    if (transfer?.id===id) stop('Codex의 generated_images 아래에 있는 시안만 보낼 수 있습니다. 경로, 형식과 용량을 확인하세요. 한 장은 16MB, 합계는 32MB까지입니다.');
  }};
}
