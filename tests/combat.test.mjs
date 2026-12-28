import assert from "node:assert";
import { chainNext, comboScale, hurtDuration, pushback, isPerfectParry } from "../src/combat.js";
import { GROUND } from "../src/data.js";

let n = 0;
const check = (name, cond) => { assert.ok(cond, name); console.log("OK  " + name); n++; };
const F = (attack, chainHits, y = GROUND) => ({ attack, lastAttack: attack, chainHits, y });
const B = (action, crouch = false) => ({ action, crouch });

// Universal chains
check("F-F", chainNext(F("punch",1), B("punch")) === "punch2");
check("F-F-G", chainNext(F("punch2",2), B("kick")) === "finisher");
check("F-F-F", chainNext(F("punch2",2), B("punch")) === "punch3");
check("F-G", chainNext(F("punch",1), B("kick")) === "kick2");
check("G-F", chainNext(F("kick",1), B("punch")) === "retreatpunch");
check("S+F-S+F", chainNext(F("cpunch",1), B("punch",true)) === "cpunch2");
check("S+F-S+F-S+G", chainNext(F("cpunch2",2), B("kick",true)) === "lowfinisher");
check("S+F-F", chainNext(F("cpunch",1), B("punch")) === "punch");
check("S+F-F-G", chainNext(F("punch",2), B("kick")) === "finisher");
check("F-F-H", chainNext(F("punch2",2), B("special")) === "special");
check("G-H", chainNext(F("kick",1), B("special")) === "special");
check("F-F-U super", chainNext(F("punch2",2), B("super")) === "super");
check("salto+G-F", chainNext(F("airkick",1), B("punch")) === "punch");
check("salto+G-F in aria", chainNext(F("airkick",1,GROUND-200), B("punch")) === "airpunch");
check("salto+G-G in aria", chainNext(F("airkick",1,GROUND-200), B("kick")) === "airkick");
check("spazzata-F", chainNext(F("sweep",1), B("punch")) === "retreatpunch");
check("spazzata-G", chainNext(F("sweep",1), B("kick")) === "finisher");
check("niente chain a vuoto", chainNext(F("punch",0), B("punch")) === null);
check("niente quarto colpo", chainNext(F("finisher",3), B("punch")) === null);
check("niente chain da finisher", chainNext(F("punch3",3), B("special")) === null);

// Scaling / stun / pushback
check("scaling 100/85/70", comboScale(0)===1 && comboScale(1)===.85 && comboScale(2)===.7);
check("hitstun pesante > leggero", hurtDuration("finisher") > hurtDuration("punch"));
check("pushback finisher > pugno", pushback("finisher") > pushback("punch"));

// Perfect parry window
check("parata perfetta entro finestra", isPerfectParry({blocking:true,backTapAt:10,parryUsed:false},10.12));
check("parata tenuta non è perfetta", !isPerfectParry({blocking:true,backTapAt:10,parryUsed:false},10.6));
check("parata perfetta una volta sola", !isPerfectParry({blocking:true,backTapAt:10,parryUsed:true},10.1));

console.log(`\n${n} TEST SUPERATI`);
