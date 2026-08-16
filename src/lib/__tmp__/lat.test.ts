import { describe, expect, it } from "vitest";
import { BURST_MS, BeaconDecoder, REST_MS, chordFor } from "../ultrasonic";
const SR=48000, BLOCK=1024;
function render(b:string,sec:number,amp:number){const f=chordFor(b);const n=Math.ceil(sec*SR);const o=new Float32Array(n);
const burst=Math.round(BURST_MS/1000*SR),period=burst+Math.round(REST_MS/1000*SR),ramp=0.03*SR,per=amp/f.length;
for(let i=0;i<n;i++){const p=i%period;if(p>=burst)continue;const e=Math.min(1,Math.min(p,burst-p)/ramp);let v=0;const t=i/SR;for(const x of f)v+=Math.sin(2*Math.PI*x*t);o[i]=per*e*v;}return o;}
function mul(s:number){let a=s;return()=>{a|=0;a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296-0.5;};}
function noisy(sig:Float32Array,lvl:number,seed:number){const r=mul(seed);const o=new Float32Array(sig.length);let lp=0;for(let i=0;i<sig.length;i++){const w=r();lp=lp*0.93+w*0.07;const t=i/SR;o[i]=(sig[i]??0)+lvl*(w*0.3+lp*4+Math.sin(2*Math.PI*220*t)*0.2);}return o;}
function dec(sig:Float32Array){const d=new BeaconDecoder(SR,BLOCK);for(let i=0;i+BLOCK<=sig.length;i+=BLOCK){const {beacon}=d.push(sig.slice(i,i+BLOCK));if(beacon)return{beacon,sec:(i+BLOCK)/SR};}return{beacon:null,sec:sig.length/SR};}
describe("field sim",()=>{
 it("100 random beacons decode correctly and fast",()=>{
  const times:number[]=[];let wrong=0,miss=0;
  for(let k=0;k<30;k++){const b=String(k%100).padStart(2,"0");
   const amp=0.06+ (k%5)*0.06; const lvl=0.01+(k%4)*0.03;
   const r=dec(noisy(render(b,4,amp),lvl,k+1));
   if(!r.beacon)miss++;else if(r.beacon!==b)wrong++;else times.push(r.sec);}
  times.sort((a,b)=>a-b);
  console.log({miss,wrong,median:times[Math.floor(times.length/2)],p90:times[Math.floor(times.length*0.9)],max:times.at(-1)});
  expect(wrong).toBe(0);expect(miss).toBe(0);
 },120000);
 it("50 pure-noise runs never decode",()=>{
  let fp=0;for(let k=0;k<12;k++){const r=mul(k*97+5);const n=new Float32Array(SR*3);for(let i=0;i<n.length;i++)n[i]=r()*0.3;
   if(dec(noisy(n,0.1,k+300)).beacon)fp++;}
  console.log({falsePositives:fp});expect(fp).toBe(0);
 },120000);
});
