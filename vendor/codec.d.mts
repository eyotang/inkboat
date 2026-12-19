export function sha256(data:Uint8Array):Uint8Array;
export function zipSync(files:Record<string,Uint8Array>,options:{level:number}):Uint8Array;
export function unzipSync(data:Uint8Array,options?:{filter:(info:{name:string,size:number,originalSize:number})=>boolean}):Record<string,Uint8Array>;
