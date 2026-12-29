// Static, bounded raster images only. Never silently scan just frame one.
export const MAX_BYTES=16*1024*1024, MAX_PIXELS=24_000_000;
const tag=(b,i,n)=>String.fromCharCode(...b.subarray(i,i+n));
const invalid=()=>{throw Error('Use a valid still JPEG, PNG, WebP or GIF, or a simple static SVG icon. Animated images are blocked.');};
export function looksLikeImage(bytes,name='',mime=''){
  if (/^image\//i.test(mime.trim()) || /\.(?:jpe?g|jpe|jfif|png|apng|gif|webp|svgz?|ico|cur|bmp|tiff?|avifs?|heic|heif|jp2|jxl|jxr|psd|qoi)(?:\.br)?$/i.test(name.split(/[?#]/)[0].trim()))return true;
  const s=tag(bytes,0,512);
  return /^(?:\xff\xd8\xff|\x89PNG|GIF8|RIFF....WEBP|II\*\0|MM\0\*|8BPS|qoif|BM....\0\0\0\0|....ftyp(?:avif|avis|heic|heif|mif1|msf1|heix|hevx)|\0\0\0\x0c(?:JXL |jP  )|\0\0[\x01\x02]\0.\0)/s.test(s)
    || /^(?:\xef\xbb\xbf)?\s*(?:<\?xml[^>]*>\s*)?<svg[\s>\/]/i.test(s);
}
export function dimensions(w,h){
  if (!w||!h||w>16384||h>16384||w*h>MAX_PIXELS) throw Error('Images must be under 24 megapixels and 16,384 pixels on each side.');
}
export function inspect(b){
  if (!b.length||b.length>MAX_BYTES)throw Error('Choose an image up to 16 MiB.');
  if (b.length<12)invalid();
  if (b[0]===60||b[0]===239||[9,10,13,32].includes(b[0]))return inspectIcon(b);
  const view=new DataView(b.buffer,b.byteOffset,b.length);
  const u16=(i,le=false)=>view.getUint16(i,le),u32=(i,le=false)=>view.getUint32(i,le);
  const u24=i=>b[i]+(b[i+1]<<8)+(b[i+2]<<16);
  function good(type,w,h){dimensions(w,h);return 'image/'+type;}
  if(tag(b,0,8)==='\x89PNG\r\n\x1a\n' && tag(b,12,4)==='IHDR'){
    for(let i=8;i+12<=b.length;){
      const kind=tag(b,i+4,4);
      i+=12+u32(i);
      if(i>b.length||['acTL','fcTL','fdAT'].includes(kind))invalid();
      if(kind==='IEND'&&i===b.length)return good('png',u32(16),u32(20));
    }
  }else if(tag(b,0,2)==='\xff\xd8'){
    for(let i=2;i+4<=b.length;){
      if(b[i++]!==255)invalid();
      while(b[i]===255)i++;
      const code=b[i++],size=u16(i);
      if(size<2||i+size>b.length||code===0xda)invalid();
      if([0xc0,0xc1,0xc2].includes(code))return good('jpeg',u16(i+5),u16(i+3));
      i+=size;
    }
  }else if(tag(b,0,4)==='RIFF' && tag(b,8,4)==='WEBP' && u32(4,true)+8===b.length){
    let width,height;
    for(let i=12;i+8<=b.length;){
      const type=tag(b,i,4),n=u32(i+4,true),start=i+8;
      i=start+n+(n&1);
      if(i>b.length||type==='ANIM'||type==='ANMF')invalid();
      if(type==='VP8X'){
        if(n<10||b[start]&2)invalid();
        dimensions(1+u24(start+4),1+u24(start+7));
      }else if(type==='VP8L'||type==='VP8 '){
        if(width)invalid();
        if(type==='VP8L'){
          const flags=u32(start+1,true);
          width=1+(flags&16383);height=1+((flags>>>14)&16383);
        }else{
          width=u16(start+6,true)&16383;height=u16(start+8,true)&16383;
        }
      }
    }
    return good('webp',width,height);
  }else if(/^GIF8[79]a$/.test(tag(b,0,6))){
    const palette=x=>x&128?6<<(x&7):0;
    let frames=0,i=13+palette(b[10]);
    while(i<b.length){
      const kind=b[i++];
      if(kind===0x3b && frames===1 && i===b.length)return good('gif',u16(6,true),u16(8,true));
      if(kind===0x21)i++;
      else if(kind===0x2c){
        if(++frames>1)invalid();
        dimensions(u16(i+4,true),u16(i+6,true));
        i+=10+palette(b[i+8]);
      }else invalid();
      while(i<b.length && b[i])i+=b[i]+1;
      i++;
    }
  }
  invalid();
}

// Some release folders contain SVG app icons. Accept a bounded subset of
// geometric shapes and in-document paints. These still require both models.
// Reject active, externally referenced, embedded and animated content.
function inspectIcon(bytes){
  if(bytes.length>512*1024)invalid();
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim();
  const svg=text.replace(/^<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']utf-8["'])?\s*\?>\s*/i,'');
  if(!/^<svg\s/.test(svg)||!/<\/svg>$/.test(svg)||
     !/^<svg\s[^>]*\bxmlns=["']http:\/\/www\.w3\.org\/2000\/svg["']/.test(svg)||
     /[&\\]|<!|<\?|@|\bon[\w-]+\s*=|(?:href|style|src|base)\s*=|\/\*/i.test(svg)||
     /url\s*\((?!#[a-z0-9_.-]+\))/i.test(svg))invalid();
  let elements=0;
  for(const match of svg.matchAll(/<\/?([^\s/>]+)/g)){
    if(++elements>8000||! /^(?:svg|g|defs|rect|circle|ellipse|path|line|polygon|polyline|clipPath|linearGradient|radialGradient|stop|pattern|title|desc)$/.test(match[1]))invalid();
  }
  return 'image/svg+xml';
}
