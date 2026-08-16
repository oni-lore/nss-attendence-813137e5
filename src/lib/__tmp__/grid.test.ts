import { describe, it } from "vitest";
import { BURST_MS, BeaconDecoder, REST_MS, chordFor } from "../ultrasonic";
const SR=48000, BLOCK=1024;
function render(b:string,sec:number,amp:number){const f=chordFor(b);const n=Math.ceil(sec*SR);const o=new Float32Array(n);
const burst=Math.round(BURST_MS/1000*SR),period=burst+Math.round(REST_MS/1000*SR),ramp=0.03*SR,per=amp/f.length;
for(let i=0;i<n;i++){const p=i%period;if(p>=burst)continue;const e=Math.min(1,Math.min(p,burst-p)/ramp);let v=0;const t=i/SR;for(const x of f)v+=Math.sin(2*Math.PI*x*t);o[i]=per*e*v;}return o;}
function mul(s:number){let a=s;return()=>{a|=0;a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296-0.5;};}
function noisy(sig:Float32Array,lvl:number,seed:number){const r=mul(seed);const o=new Float32Array(sig.length);let lp=0;for(let i=0;i<sig.length;i++){const w=r();lp=lp*0.93+w*0.07;const t=i/SR;o[i]=(sig[i]??0)+lvl*(w*0.3+lp*4+Math.sin(2*Math.PI*220*t)*0.2);}return o;}
function dec(sig:Float32Array){const d=new BeaconDecoder(SR,BLOCK);for(let i=0;i+BLOCK<=sig.length;i+=BLOCK){const {beacon}=d.push(sig.slice(i,i+BLOCK));if(beacon)return{beacon,sec:(i+BLOCK)/SR};}return{beacon:null,sec:sig.length/SR};}
describe("grid",()=>{ it("amp x noise",()=>{
 for(const amp of [0.30,0.18,0.10,0.06]){const row:string[]=[];
  for(const lvl of [0.0,0.02,0.05,0.10]){let ok=0,wrong=0;const ts:number[]=[];
   for(let k=0;k<6;k++){const b=String((k*17+3)%100).padStart(2,"0");const r=dec(noisy(render(b,8,amp),lvl,k*13+1));
    if(r.beacon===b){ok++;ts.push(r.sec);}else if(r.beacon)wrong++;}
   ts.sort((a,b)=>a-b);row.push(`n${lvl}: ${ok}/6 w${wrong} t=${ts.length?ts[Math.floor(ts.length/2)]!.toFixed(2):"-"}`);}
  console.log(`amp ${amp} | ${row.join(" | ")}`);}
},300000);});
