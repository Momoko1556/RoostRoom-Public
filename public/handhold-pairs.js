import {affectionAtlasEntries} from './affection-atlases.js';
// Authored transparent 4-cel handhold strips. No role or room identity is encoded.
const order=['classic','modern','vintage'];
export const atlasEntries=Object.freeze({
 'classic-peach__classic-ink':{"width":1936,"height":628,"leftFoot":159.25,"rightFoot":372.75,"sole":622,"artHeight":616.0,"url":"/paint/pairs/handhold/classic-peach__classic-ink-gaze2.webp","file":"paint/people/双人/handhold/classic-peach__classic-ink.webp"},
 "classic-ink__classic-ink":{"width":1868,"height":622,"leftFoot":115.0,"rightFoot":365.0,"sole":617,"artHeight":611.5,"url":"/paint/pairs/handhold/classic-ink__classic-ink.webp","file":"paint/people/双人/handhold/classic-ink__classic-ink.webp"},
 "classic-ink__modern-ink":{"width":1948,"height":652,"leftFoot":125.5,"rightFoot":374.0,"sole":647,"artHeight":641.0,"url":"/paint/pairs/handhold/classic-ink__modern-ink.webp","file":"paint/people/双人/handhold/classic-ink__modern-ink.webp","reversed":true},
 "classic-ink__vintage-ink":{"width":1936,"height":664,"leftFoot":128.0,"rightFoot":373.25,"sole":659,"artHeight":653.0,"url":"/paint/pairs/handhold/classic-ink__vintage-ink.webp","file":"paint/people/双人/handhold/classic-ink__vintage-ink.webp"},
 "classic-peach__classic-peach":{"width":2160,"height":625,"leftFoot":134.0,"rightFoot":405.5,"sole":620,"artHeight":615.0,"url":"/paint/pairs/handhold/classic-peach__classic-peach.webp","file":"paint/people/双人/handhold/classic-peach__classic-peach.webp"},
 "classic-peach__modern-ink":{"width":1988,"height":665,"leftFoot":138.5,"rightFoot":383.0,"sole":660,"artHeight":654.0,"url":"/paint/pairs/handhold/classic-peach__modern-ink.webp","file":"paint/people/双人/handhold/classic-peach__modern-ink.webp"},
 "classic-peach__modern-peach":{"width":1984,"height":650,"leftFoot":151.5,"rightFoot":382.0,"sole":645,"artHeight":639.0,"url":"/paint/pairs/handhold/classic-peach__modern-peach.webp","file":"paint/people/双人/handhold/classic-peach__modern-peach.webp"},
 "classic-peach__vintage-ink":{"width":2020,"height":652,"leftFoot":141.5,"rightFoot":396.0,"sole":647,"artHeight":641.0,"url":"/paint/pairs/handhold/classic-peach__vintage-ink.webp","file":"paint/people/双人/handhold/classic-peach__vintage-ink.webp"},
 "classic-peach__vintage-peach":{"width":2048,"height":646,"leftFoot":157.5,"rightFoot":384.5,"sole":641,"artHeight":636.0,"url":"/paint/pairs/handhold/classic-peach__vintage-peach.webp","file":"paint/people/双人/handhold/classic-peach__vintage-peach.webp"},
 "modern-ink__modern-ink":{"width":2012,"height":687,"leftFoot":130.0,"rightFoot":373.0,"sole":682,"artHeight":676.0,"url":"/paint/pairs/handhold/modern-ink__modern-ink.webp","file":"paint/people/双人/handhold/modern-ink__modern-ink.webp"},
 "modern-ink__vintage-ink":{"width":1932,"height":665,"leftFoot":128.5,"rightFoot":374.0,"sole":660,"artHeight":655.0,"url":"/paint/pairs/handhold/modern-ink__vintage-ink.webp","file":"paint/people/双人/handhold/modern-ink__vintage-ink.webp"},
 "modern-peach__classic-ink":{"width":1984,"height":681,"leftFoot":129.0,"rightFoot":374.25,"sole":676,"artHeight":670.0,"url":"/paint/pairs/handhold/modern-peach__classic-ink.webp","file":"paint/people/双人/handhold/modern-peach__classic-ink.webp"},
 "modern-peach__modern-ink":{"width":1916,"height":633,"leftFoot":136.75,"rightFoot":381.75,"sole":627,"artHeight":621.0,"url":"/paint/pairs/handhold/modern-peach__modern-ink-gaze2.webp","file":"paint/people/双人/handhold/modern-peach__modern-ink.webp"},
 "modern-peach__modern-peach":{"width":1972,"height":666,"leftFoot":135.5,"rightFoot":360.25,"sole":661,"artHeight":656.0,"url":"/paint/pairs/handhold/modern-peach__modern-peach.webp","file":"paint/people/双人/handhold/modern-peach__modern-peach.webp"},
 "modern-peach__vintage-ink":{"width":1932,"height":673,"leftFoot":128.25,"rightFoot":365.25,"sole":668,"artHeight":662.0,"url":"/paint/pairs/handhold/modern-peach__vintage-ink.webp","file":"paint/people/双人/handhold/modern-peach__vintage-ink.webp"},
 "modern-peach__vintage-peach":{"width":2048,"height":666,"leftFoot":135.75,"rightFoot":376.5,"sole":661,"artHeight":656.0,"url":"/paint/pairs/handhold/modern-peach__vintage-peach.webp","file":"paint/people/双人/handhold/modern-peach__vintage-peach.webp"},
 "vintage-ink__vintage-ink":{"width":2152,"height":625,"leftFoot":130.0,"rightFoot":408.0,"sole":620,"artHeight":615.0,"url":"/paint/pairs/handhold/vintage-ink__vintage-ink.webp","file":"paint/people/双人/handhold/vintage-ink__vintage-ink.webp"},
 "vintage-peach__classic-ink":{"width":1960,"height":665,"leftFoot":131.5,"rightFoot":366.5,"sole":660,"artHeight":654.0,"url":"/paint/pairs/handhold/vintage-peach__classic-ink.webp","file":"paint/people/双人/handhold/vintage-peach__classic-ink.webp"},
 "vintage-peach__modern-ink":{"width":1968,"height":617,"leftFoot":132.0,"rightFoot":377.75,"sole":612,"artHeight":606.0,"url":"/paint/pairs/handhold/vintage-peach__modern-ink.webp","file":"paint/people/双人/handhold/vintage-peach__modern-ink.webp"},
 "vintage-peach__vintage-ink":{"width":1916,"height":594,"leftFoot":123.5,"rightFoot":372.75,"sole":588,"artHeight":581.0,"url":"/paint/pairs/handhold/vintage-peach__vintage-ink-gaze2.webp","file":"paint/people/双人/handhold/vintage-peach__vintage-ink.webp"},
 "vintage-peach__vintage-peach":{"width":2136,"height":635,"leftFoot":132.75,"rightFoot":401.75,"sole":630,"artHeight":625.0,"url":"/paint/pairs/handhold/vintage-peach__vintage-peach.webp","file":"paint/people/双人/handhold/vintage-peach__vintage-peach.webp"},
});
const id=c=>c&&order.includes(c.skin)&&['ink','peach'].includes(c.who)?c.skin+'-'+c.who:null;
const rank=c=>order.indexOf(c.skin);
const validAtlas=e=>Boolean(e&&typeof e.url==='string'&&typeof e.file==='string'&&Number.isInteger(e.width)&&e.width>0&&e.width%4===0&&Number.isInteger(e.height)&&e.height>0&&[e.leftFoot,e.rightFoot,e.sole,e.artHeight].every(Number.isFinite)&&e.leftFoot>=0&&e.rightFoot>e.leftFoot&&e.rightFoot<e.width/4&&e.sole>0&&e.sole<=e.height&&e.artHeight>0&&e.artHeight<=e.height);

export const affectionLabels=Object.freeze({'hold-hands':'牵手',kiss:'亲亲',hug:'抱抱',lift:'举高高'});
export const isAffection=action=>Object.hasOwn(affectionLabels,action);
export const affectionInviteText=action=>isAffection(action)?'可以'+affectionLabels[action]+'吗？':null;
export const affectionActions=(player,agent)=>player?.who===agent?.who?['hold-hands','hug']:['hold-hands','kiss','hug','lift'];
export const allAffectionAtlases=Object.freeze({'hold-hands':atlasEntries,...affectionAtlasEntries});
export function affectionFor(player,agent,action){
 const p=id(player),a=id(agent);if(!p||!a||!affectionActions(player,agent).includes(action))return null;
 // Canonical pair order: female left for mixed pairs, then theme order for same gender.
 // Roles swap places to fit the drawing, never mirror asymmetric hair or clothing.
 const playerLeft=player.who!==agent.who?player.who==='peach':rank(player)<=rank(agent);
 const left=playerLeft?p:a,right=playerLeft?a:p,key=left+'__'+right,entry=allAffectionAtlases[action]?.[key];
 return validAtlas(entry)?{...entry,key,action,assetKey:action+':'+key,playerLeft:entry.reversed?!playerLeft:playerLeft,signature:p+'|'+a,left:entry.reversed?right:left,right:entry.reversed?left:right,allFemale:player.who==='peach'&&agent.who==='peach'}:null;
}
export const handholdFor=(player,agent)=>affectionFor(player,agent,'hold-hands');
export function affectionGeometry(pair){
 const y=422, center=422;
 // Match characterScale(y, who) at this fixed, open rug location.
 const nominal=(205+60+Math.max(0,Math.min(170,y-365))*.14)*.74*(pair.allFemale?.94:1);
 const scale=nominal/pair.artHeight, gap=(pair.rightFoot-pair.leftFoot)*scale;
 const L=Math.floor(center-gap/2),R=Math.ceil(center+gap/2);
 const floor={player:{x:pair.playerLeft?L:R,y},agent:{x:pair.playerLeft?R:L,y}};
 return {floor,x:L-pair.leftFoot*scale,y:y-pair.sole*scale,width:pair.width/4*scale,height:pair.height*scale,depth:10+y};
}

export const handholdGeometry=affectionGeometry;
// Brief gestures run once per accepted invitation. Their final cel is the original
// planted stance, so a lift returns to the ground before the paired art is removed.
const briefTimings=Object.freeze({kiss:[600,800,950,700,650],lift:[650,750,1900,950,650]});
export const affectionEndsAt=action=>briefTimings[action]?.reduce((a,b)=>a+b,0)??null;
export function affectionFrame(action,elapsed,reduced=false){
 const t=Math.max(0,elapsed);
 const spans=briefTimings[action];
 if(spans){
  const end=affectionEndsAt(action);
  if(t>=end-spans[4])return 0;
  if(reduced)return 2;
  let phase=t;
  for(let f=0;f<4;f++){if(phase<spans[f])return f;phase-=spans[f];}
  return 0;
 }
 if(reduced)return 2;
 if(action==='hug')return t<450?0:t<1100?1:t<3450?2:t<4050?3:((t-4050)%3000<2450?2:1);
 return t<260?0:t<500?1:((t-500)%2250<1660?2:3);
}
