// PDF.js is installed once, served only from the loopback allowlist. No CDN or PDF upload.
let libraryPromise;
async function pdfLibrary(){
  if(!libraryPromise)libraryPromise=import('/vendor/pdfjs/build/pdf.mjs').then(lib=>{
    if(lib.version!=='4.10.38')throw Error('Unexpected PDF.js version');
    lib.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/build/pdf.worker.mjs';return lib;
  }).catch(error=>{libraryPromise=null;throw error;});
  return libraryPromise;
}
async function pdfDocument(blob){
  const lib=await pdfLibrary();
  const task=lib.getDocument({data:new Uint8Array(await blob.arrayBuffer()),cMapUrl:'/vendor/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:'/vendor/pdfjs/standard_fonts/',isEvalSupported:false,enableXfa:false,useSystemFonts:true});
  try{return {task,document:await task.promise};}catch(error){await task.destroy().catch(()=>{});throw error;}
}
export async function readPdfPageText(blob,number){
  const {task,document}=await pdfDocument(blob);try{if(!Number.isSafeInteger(number)||number<1||number>document.numPages)throw Error('PDF page out of bounds');const page=await document.getPage(number),content=await page.getTextContent();return content.items.map(i=>typeof i.str==='string'?i.str+(i.hasEOL?'\n':' '):'').join('').trim();}finally{await task.destroy();}
}
export async function inspectPdfPages(blob){
  const {task,document}=await pdfDocument(blob);try{return document.numPages;}finally{await task.destroy();}
}
export async function openPdfCanvas(blob,host,env=window){
  const {task,document}=await pdfDocument(blob);
  const canvas=host.ownerDocument.createElement('canvas');canvas.setAttribute('aria-label','صفحه PDF');canvas.style.cssText='display:block;max-width:100%;margin:auto;background:white';host.append(canvas);
  let generation=0,active=null,disposed=false;
  async function render(number,fit=true){
    if(disposed||!Number.isSafeInteger(number)||number<1||number>document.numPages)throw Error('PDF page out of bounds');
    const g=++generation;active?.cancel();const page=await document.getPage(number);if(disposed||g!==generation)return false;
    const natural=page.getViewport({scale:1}),width=Math.max(160,host.clientWidth||800),height=Math.max(180,(env.innerHeight||800)*0.68);
    const scale=Math.min(3,width/natural.width,fit?height/natural.height:3),viewport=page.getViewport({scale});
    const ratio=Math.min(env.devicePixelRatio||1,2,4096/Math.max(viewport.width,viewport.height));
    // Draw to a separate canvas, then publish only the completed page; cancelled renders never replace it.
    const scratch=host.ownerDocument.createElement('canvas');scratch.width=Math.max(1,Math.ceil(viewport.width*ratio));scratch.height=Math.max(1,Math.ceil(viewport.height*ratio));
    active=page.render({canvasContext:scratch.getContext('2d'),viewport,transform:ratio===1?null:[ratio,0,0,ratio,0,0]});
    try{await active.promise;}catch(error){if(disposed||g!==generation||error.name==='RenderingCancelledException')return false;throw error;}
    if(disposed||g!==generation)return false;
    canvas.width=scratch.width;canvas.height=scratch.height;canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';canvas.getContext('2d').drawImage(scratch,0,0);
    canvas.dataset.renderedPage=String(number);canvas.dataset.pageCount=String(document.numPages);canvas.dataset.fitPage=String(fit);page.cleanup();return true;
  }
  return {numPages:document.numPages,render,dispose(){if(disposed)return;disposed=true;generation++;active?.cancel();canvas.remove();task.destroy().catch(()=>{});}};
}
