import { describe, expect, it } from "vitest";
import { BeaconDecoder } from "../ultrasonic";
const SR=48000,BLOCK=1024;
function mul(s:number){let a=s;return()=>{a|=0;a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296-0.5;};}
function dec(sig:Float32Array){const d=new BeaconDecoder(SR,BLOCK);for(let i=0;i+BLOCK<=sig.length;i+=BLOCK){const{beacon}=d.push(sig.slice(i,i+BLOCK));if(beacon)return beacon;}return null;}
describe("false alarms",()=>{it("30 hostile noise clips stay silent",()=>{
 let fp=0;const hits:string[]=[];
 for(let k=0;k<30;k++){const r=mul(k*31+9);const n=new Float32Array(SR*5);let hp=0,prev=0;
  for(let i=0;i<n.length;i++){const w=r();hp=0.6*(hp+w-prev);prev=w;const t=i/SR;
   // white + ultrasonic-band hiss + jangling keys (random high partials)
   n[i]=w*0.2+hp*0.6+Math.sin(2*Math.PI*(15000+((k*300+i*7)%4000))*t)*0.15+Math.sin(2*Math.PI*16750*t)*0.05;}
  const b=dec(n);if(b){fp++;hits.push(b);} }
 console.log({falsePositives:fp,hits});expect(fp).toBe(0);
},300000);});
