// Candidate read/gait landmarks in 256x360 source pixels; they do not change world anchors.
const candidateJog=Object.freeze(Array.from({length:8},(_,i)=>'jog-side-'+String(i*2).padStart(2,'0')));
export const castMotion=Object.freeze({
 classic:Object.freeze({ink:{book:[134,200,35],napHead:1,arm:[176,104,160,215,117,0]},peach:{book:[126,193,36],napHead:1,arm:[173,101,154,212,112,0]}}),
 modern:Object.freeze({ink:{run:candidateJog,book:[129,194,31],napHead:1,arm:[153,144,217,244,200,-44]},peach:{run:candidateJog,book:[117,192,30],napHead:1,arm:[149,128,190,245,174,-22]}}),
 vintage:Object.freeze({ink:{run:candidateJog,book:[127,209,37],napHead:1,arm:[154,149,193,223,180,-27]},peach:{run:candidateJog,book:[124,221,34],napHead:1,arm:[148,146,197,219,183,-28]}}),
});
