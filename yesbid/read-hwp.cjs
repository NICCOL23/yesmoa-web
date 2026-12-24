'use strict';
// Read HWP 5 compound-document text records for offline evidence review.
const fs=require('node:fs'),zlib=require('node:zlib');
function extractBuffer(b){
 if(b.length>16000000)throw Error('HWP size limit');if(b.subarray(0,8).toString('hex')!=='d0cf11e0a1b11ae1')throw Error('Not HWP5 compound file');
 const size=1<<b.readUInt16LE(30),miniSize=1<<b.readUInt16LE(32),sector=n=>b.subarray((n+1)*size,(n+2)*size),valid=n=>n<0xfffffffa;
 const dif=[];for(let i=0;i<109;i++){const n=b.readUInt32LE(76+4*i);if(valid(n))dif.push(n)}
 let d=b.readUInt32LE(68);for(let k=0;k<b.readUInt32LE(72)&&valid(d);k++){const s=sector(d);for(let i=0;i<size/4-1;i++){const n=s.readUInt32LE(4*i);if(valid(n))dif.push(n)}d=s.readUInt32LE(size-4)}
 const fat=[];for(const n of dif.slice(0,b.readUInt32LE(44))){const s=sector(n);for(let i=0;i<s.length;i+=4)fat.push(s.readUInt32LE(i))}
 function chain(start,table,read,max=100000){const out=[],seen=new Set();for(let n=start;valid(n);n=table[n]){if(!Number.isInteger(n)||seen.has(n)||out.length>max)throw Error('Invalid compound chain');seen.add(n);out.push(read(n))}return Buffer.concat(out)}
 const dir=chain(b.readUInt32LE(48),fat,sector),entries=[];
 for(let p=0;p+128<=dir.length;p+=128){const len=dir.readUInt16LE(p+64);entries.push({name:len?dir.subarray(p,p+len-2).toString('utf16le'):'',type:dir[p+66],start:dir.readUInt32LE(p+116),size:Number(dir.readBigUInt64LE(p+120))})}
 const root=entries.find(e=>e.type===5);const miniRoot=chain(root.start,fat,sector).subarray(0,root.size),mf=chain(b.readUInt32LE(60),fat,sector),miniFat=[];for(let p=0;p<mf.length;p+=4)miniFat.push(mf.readUInt32LE(p));
 function stream(e){return (e.size<b.readUInt32LE(56)?chain(e.start,miniFat,n=>miniRoot.subarray(n*miniSize,(n+1)*miniSize)):chain(e.start,fat,sector)).subarray(0,e.size)}
 const header=stream(entries.find(e=>e.name==='FileHeader')),flags=header.readUInt32LE(36);if(flags&2)throw Error('Password-protected HWP');
 const text=[];for(const e of entries.filter(e=>e.type===2&&/^Section\d+$/.test(e.name))){let s=stream(e);if(flags&1)s=zlib.inflateRawSync(s,{maxOutputLength:16000000});for(let p=0;p+4<=s.length;){const h=s.readUInt32LE(p);p+=4;let len=h>>>20;if(len===4095){len=s.readUInt32LE(p);p+=4}if(p+len>s.length)throw Error('Invalid HWP record');if((h&1023)===67)text.push(s.subarray(p,p+len).toString('utf16le').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''));p+=len}}
 return text.join('\n');
}
function extract(file){return extractBuffer(fs.readFileSync(file))}
if(require.main===module)process.stdout.write(extract(process.argv[2]));module.exports={extract,extractBuffer};

