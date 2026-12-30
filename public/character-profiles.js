// Appearance only: never a binding, identity, asset URL, or role permission.
const skins=Object.freeze(['classic','modern','vintage']);
const actors=Object.freeze(['ink','peach']);
export const castIds=Object.freeze(['theme-ink','theme-peach',...skins.flatMap(s=>actors.map(w=>s+'-'+w))]);
const known=new Set(castIds);
export function isCast(selection){return typeof selection==='string'&&known.has(selection);}
export function normalizeCast(selection,kind){return isCast(selection)?selection:kind==='agent'?'theme-ink':'theme-peach';}
export function resolveCast(selection,skin,kind){
 const [theme,who]=normalizeCast(selection,kind).split('-');
 return {skin:theme==='theme'?(skins.includes(skin)?skin:'classic'):theme,who};
}
const isResolvedCast=c=>Boolean(c&&typeof c==='object'&&!Array.isArray(c)&&skins.includes(c.skin)&&actors.includes(c.who));
// Shared authored composites show Peach at left, Ink at right.
// Same-character or cross-theme pairs remain valid, but use independent sprites.
export function napComposite(left,right){
 if(!isResolvedCast(left)||!isResolvedCast(right)||left.skin!==right.skin||left.who===right.who)return null;
 return {skin:left.skin,mirror:left.who==='ink'};
}
export function loungeSeatX(kind,wide){
 return kind==='agent'?(wide===true?713:696):(wide===true?605:622);
}
