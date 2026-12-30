// The visual state machine may request compatibility names after direct actions.
// Resolve those names within the chosen cast; a theme must never borrow another costume.
import {castMotion} from './cast-motion.js';
export const actionAliases=Object.freeze({drink:'tea-hold',eat:'eat-hold','fridge-eat':'eat-bite'});
export function canonicalAction(state){return Object.hasOwn(actionAliases,state)?actionAliases[state]:state;}
export function castAssetState(skin,who,state){
 const config=castMotion[skin]?.[who];
 state=canonicalAction(state);
 if(!config?.run||!/^jog-side-\d{2}$/.test(state)||config.run.includes(state))return state;
 return config.run[Math.min(config.run.length-1,Math.floor(Number(state.slice(-2))*config.run.length/16))];
}
