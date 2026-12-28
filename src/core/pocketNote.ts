// A single offline document. No account, network access, analytics or hosted script.
export const pocketNote = `<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>砚舟 · 随手记</title>
<style>
:root{color-scheme:light dark;font:17px/1.55 system-ui}body{margin:4vh auto;padding:1rem;max-width:32rem}
textarea,button,label{display:block;box-sizing:border-box;border:1px solid #97857477;border-radius:.7rem;font:inherit;padding:.65rem;margin:.5rem 0}
textarea,audio,button{width:100%}img{max-height:30vh;max-width:100%}input{display:block;max-width:100%}
#save{background:#813d30;color:white;font-weight:bold}small,output{display:block;opacity:.85}h1{font-size:1.4rem}
</style><h1>砚舟 · 随手记</h1>
<small>本机离线使用 · 一条灵感可带一张图或一段语音。明文文件请只发给信任的设备。</small>
<textarea id="note" maxlength="500" rows="5" placeholder="写下此刻的想法，或只添加附件"></textarea>
<div id="label" hidden><span id="tag" style="overflow-wrap:anywhere"></span><button id="dropTag">移除独立标签</button></div>
<label>拍照或选图<input type="file" accept="image/*" id="photo"></label>
<label>录音或选择已有语音<input type="file" accept="audio/*" capture="user" id="voice"></label>
<button id="record">开始录音</button><img id="image" hidden alt="当前图片"><audio id="player" controls hidden></audio>
<button id="remove" hidden>移除附件</button>
<button id="save">保存灵感包</button><button id="share">分享这一条</button>
<label>读取另一台设备的灵感包<input type="file" id="load"></label><output role="status" id="status"></output>
<script>
const el=id=>document.getElementById(id), tell=t=>el('status').textContent=t;
let media='',rec=null,working=false,timer;
function attach(url){
 media=url; const image=url.startsWith('data:image/');
 el('image').hidden=!image; el('player').hidden=image||!url; el('remove').hidden=!url;
 for(const id of ['player','image'])el(id).removeAttribute('src');
 if(url)el(image?'image':'player').src=url;
}
let edited=0,tag='';
function label(value){
 tag=value; el('label').hidden=!tag;el('tag').textContent=tag?'独立标签 · '+tag:'';
}
el('dropTag').onclick=()=>{edited++;label('')};
el('note').oninput=()=>edited++;
el('remove').onclick=()=>{edited++;attach('')};
function asURL(blob){return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(blob)})}
async function picture(file){
 const img=new Image(),src=URL.createObjectURL(file);img.src=src;
 try{await img.decode();const c=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(img.width,img.height));
 c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 return c.toDataURL('image/jpeg',.84)}finally{URL.revokeObjectURL(src)}
}
async function audio(file){
 const ctx=new AudioContext();
 try{const buf=await ctx.decodeAudioData(await file.arrayBuffer());if(!buf.duration||buf.duration>120)throw Error();
 const rate=16000,n=Math.ceil(buf.duration*rate),off=new OfflineAudioContext(1,n,rate),s=off.createBufferSource();
 s.buffer=buf;s.connect(off.destination);s.start();const a=(await off.startRendering()).getChannelData(0);
 const out=new DataView(new ArrayBuffer(44+n*2)),tag=(i,t)=>[...t].forEach((ch,j)=>out.setUint8(i+j,ch.charCodeAt(0)));
 tag(0,'RIFF');tag(8,'WAVEfmt ');tag(36,'data');
 for(const [i,v] of [[4,36+n*2],[16,16],[24,rate],[28,rate*2],[40,n*2]])out.setUint32(i,v,true);
 for(const [i,v] of [[20,1],[22,1],[32,2],[34,16]])out.setUint16(i,v,true);
 for(let i=0;i<n;i++)out.setInt16(44+i*2,Math.max(-1,Math.min(1,a[i]))*32767,true);
 return asURL(new Blob([out.buffer],{type:'audio/wav'}))}finally{await ctx.close()}
}
async function take(file,convert){
 if(!file||working||rec)return;working=true;tell('正在处理…');
 try{if(file.size>24*1024*1024)throw Error();const url=await convert(file);
 if(!url||url.length>5592500)throw Error();attach(url);tell('已添加，保存后可在砚舟导入。')}
 catch{tell('无法读取，原稿保留。请用较小图片或两分钟内的录音重试。')}finally{working=false}
}
for(const id of ['photo','voice'])el(id).onchange=e=>{take(e.target.files[0],id==='photo'?picture:audio);e.target.value=''};
el('record').onclick=async()=>{
 if(working)return;if(rec){if(rec.state==='recording')rec.stop();return}
 let stream;working=true;
 try{stream=await navigator.mediaDevices.getUserMedia({audio:true});rec=new MediaRecorder(stream);const chunks=[];
 rec.ondataavailable=e=>chunks.push(e.data);rec.onstop=()=>{clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());
 const type=rec.mimeType;rec=null;el('record').textContent='开始录音';take(new Blob(chunks,{type}),audio)};
 rec.start();timer=setTimeout(()=>{if(rec?.state==='recording')rec.stop()},115000);el('record').textContent='停止录音';tell('录音中，最长约两分钟。')}
 catch{stream?.getTracks().forEach(t=>t.stop());rec=null;tell('没有麦克风权限或当前环境不支持，请改选系统录音文件。')}finally{working=false}
};
el('load').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f||working||rec)return;
 if((tag||media||el('note').value)&&!confirm('替换当前草稿？'))return;
 const revision=edited,before=el('note').value;
 working=true;try{if(f.size>6291456)throw Error();
 const p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()));
 const labeled=p.format==='inkboat-note/2';
 if((labeled?typeof p.tag!=='string'||!p.tag.trim()||p.tag.length>500||/[\\u0000-\\u001f\\u007f]/u.test(p.tag):p.format!=='inkboat-note/1')||
 Object.keys(p).length!==(labeled?4:3)||typeof p.content!=='string'||!p.content.trim()||
 p.content.length>500||typeof p.media!=='string')throw Error();
 if(p.media){
   const comma=p.media.indexOf(','),mime=p.media.slice(0,comma),body=p.media.slice(comma+1);
   if(comma<0||body.length>5592408)throw Error();
   const raw=atob(body);
   if(raw.length<24||raw.length>4194304||btoa(raw)!==body)throw Error();
   const riff=raw.startsWith('RIFF'),at8=raw.slice(8,12),byte=i=>raw.charCodeAt(i);
   const id3=raw.startsWith('ID3'),i=id3?10+byte(6)*2097152+byte(7)*16384+byte(8)*128+byte(9):0;
   const allowed={
     'data:image/png;base64':raw.startsWith(String.fromCharCode(137,80,78,71,13,10,26,10))&&raw.slice(12,16)==='IHDR',
     'data:image/jpeg;base64':byte(0)===255&&byte(1)===216&&byte(raw.length-2)===255&&byte(raw.length-1)===217,
     'data:image/webp;base64':riff&&at8==='WEBP',
     'data:audio/wav;base64':riff&&at8==='WAVE'&&raw.includes('fmt ')&&raw.includes('data'),
     'data:audio/mpeg;base64':i+4<raw.length&&byte(i)===255&&(byte(i+1)&230)===226&&(byte(i+2)&12)!==12&&(byte(i+2)>>4)!==15
   };
   if(allowed[mime]!==true)throw Error();
 }
 if(revision!==edited||before!==el('note').value)return tell('读取时草稿已变化，保留当前编辑，请重新选择灵感包。');
 attach(p.media);label(labeled?p.tag:'');el('note').value=p.content;tell('已读入，可编辑后另存。')}catch{tell('灵感包无效，原稿保留。')}finally{working=false}
};
async function send(share){
 if(working||rec)return tell('请先完成录音或处理。');
 const content=el('note').value.trim()||(media?media.startsWith('data:image/')?'图片灵感':'语音灵感':'');
 if(!content)return tell('先写些文字，或添加图片或录音。');
 const file=new File([JSON.stringify(tag?{format:'inkboat-note/2',content,media,tag}:{format:'inkboat-note/1',content,media})],'spark-'+Date.now()+'.inknote',{type:'application/octet-stream'});
 try{if(share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});tell('已交给系统分享。');return}
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 tell('请检查下载，在砚舟的「灵感素材」中导入灵感包。')}catch{tell('分享取消或失败，原稿保留。')}
}
el('save').onclick=()=>send(false);el('share').onclick=()=>send(true);
</script></html>`;
