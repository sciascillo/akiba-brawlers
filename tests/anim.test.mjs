// Test helper animazione puri.
import assert from "node:assert";
import { smoothstep, pingpongIndex, breath } from "../src/game/anim.js";
let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };

check("smoothstep estremi e centro", smoothstep(0) === 0 && smoothstep(1) === 1 && Math.abs(smoothstep(.5) - .5) < 1e-9);
check("smoothstep monotona", [0,.2,.4,.6,.8,1].every((v,i,a)=>i===0||smoothstep(v)>smoothstep(a[i-1])));
check("pingpong senza salto finale", [0,1,2,3,4,5,6].map(p=>pingpongIndex(p,4)).join() === "0,1,2,3,2,1,0");
check("pingpong n=1", pingpongIndex(7,1) === 0);
check("respiro limitato e continuo", Math.abs(breath(1.3)) <= 1 && Math.abs(breath(2.001)-breath(2)) < .01);
console.log(`\n${n} TEST ANIMAZIONE SUPERATI`);
