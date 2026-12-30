import {skinAsset} from './skins.js';
// Reuse the six reviewed painted sleepers without moving or stretching individual limbs.
const palettes=['classic','modern','vintage'];
const canvas=()=>Object.assign(document.createElement('canvas'),{width:461,height:410});
const cache=new Map(), images=new Map();
const coordinates={
 classic:{
  // Exact source outlines in original 461x410 single-occupant plates. Screen right counterpart is mirrored.
  peach:{anchor:[161,181],outline:[[81,191],[95,173],[107,163],[120,154],[119,140],[135,127],[152,114],[175,114],[193,121],[209,136],[217,149],[215,159],[206,167],[204,178],[218,181],[216,190],[205,196],[188,196],[175,188],[156,184],[132,181],[108,185]]},
  ink:{anchor:[286,181],outline:[[239,147],[240,137],[252,119],[267,107],[289,107],[313,113],[324,122],[329,140],[326,151],[319,155],[328,156],[335,157],[329,158],[319,160],[308,165],[297,172],[286,178],[276,183],[269,186],[258,186],[251,182],[246,176],[248,168],[251,160]]},
  clear:[[[73,104],[228,104],[228,196],[210,196],[190,190],[175,183],[153,178],[132,179],[110,186],[91,194],[78,195]],[[232,104],[378,104],[379,188],[350,175],[330,174],[307,182],[290,194],[272,198],[232,197]]],
  solo:[[[73,112],[229,112],[229,196],[207,196],[187,189],[165,182],[146,181],[129,182],[110,188],[78,199]],[[227,104],[378,104],[378,182],[350,164],[327,163],[304,171],[282,183],[259,189],[227,189]]]
 },
 modern:{
  peach:{anchor:[162,177],outline:[[111,157],[111,144],[119,128],[130,115],[148,107],[170,107],[189,116],[201,131],[202,144],[197,154],[192,166],[205,170],[205,179],[194,188],[177,197],[168,198],[149,189],[130,184],[111,185]]},
  ink:{anchor:[286,174],outline:[[246,134],[247,120],[260,106],[275,101],[294,101],[313,109],[325,119],[330,135],[325,145],[319,155],[335,161],[341,168],[325,175],[308,180],[294,184],[282,187],[268,182],[254,173],[254,164],[260,155]]},
  clear:[[[74,86],[228,86],[228,188],[203,190],[181,193],[162,184],[139,176],[110,171],[87,175],[73,181]],[[232,83],[382,83],[382,186],[359,177],[337,175],[319,181],[301,193],[282,196],[262,191],[232,188]]],
  solo:[[[69,104],[229,104],[229,191],[205,194],[177,200],[157,191],[138,185],[112,182],[69,186]],[[232,99],[390,99],[390,190],[365,165],[343,159],[326,162],[306,174],[282,185],[262,185],[232,184]]]
 },
 vintage:{
  peach:{anchor:[165,190],outline:[[108,170],[115,157],[118,142],[128,131],[142,118],[157,112],[177,112],[196,122],[208,132],[213,149],[207,162],[200,176],[214,184],[214,195],[200,203],[181,205],[163,195],[148,190],[126,187],[108,186]]},
  ink:{anchor:[292,185],outline:[[239,146],[244,132],[256,119],[271,113],[293,113],[313,120],[326,130],[337,143],[344,146],[365,158],[372,175],[351,177],[337,169],[320,176],[305,184],[285,200],[265,199],[244,191],[241,180],[252,172],[252,161]]},
  clear:[[[74,107],[232,107],[232,200],[208,204],[181,206],[159,197],[138,184],[110,184],[87,190],[76,195]],[[232,104],[382,104],[382,189],[361,176],[339,170],[320,173],[303,189],[288,199],[270,202],[232,201]]],
  solo:[[[74,108],[233,108],[233,200],[212,204],[184,204],[162,193],[135,184],[113,182],[86,190],[74,196]],[[232,108],[382,108],[382,185],[361,170],[338,170],[321,175],[304,189],[282,202],[261,200],[232,191]]]
 }
};
const prefix=skin=>skin==='classic'?'/paint/':'/paint/skins/'+skin+'/';
function image(skin,name){
 const key=skinAsset(skin,'/paint/bed-'+name+'.png');
 if(!images.has(key)){
  const im=new Image();im.src=key;
  images.set(key,im.decode().then(()=>{if(im.naturalWidth!==461||im.naturalHeight!==410)throw Error('Bed plate dimensions '+key);return im;}).catch(e=>{images.delete(key);throw e;}));
 }
 return images.get(key);
}
function path(ctx,points){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
function masked(img,points,blur=0,spread=0){
 const out=canvas(),ctx=out.getContext('2d'),mask=canvas(),mc=mask.getContext('2d');
 mc.fillStyle='#fff';mc.strokeStyle='#fff';mc.lineJoin='round';mc.lineWidth=spread*2;
 mc.filter=blur?'blur('+blur+'px)':'none';path(mc,points);mc.fill();if(spread)mc.stroke();
 ctx.drawImage(img,0,0);ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);
 return out;
}
function clipDraw(ctx,img,points,blur=0,spread=0){ctx.drawImage(masked(img,points,blur,spread),0,0)}
function valid(c){return c===null||c&&palettes.includes(c.skin)&&['ink','peach'].includes(c.who)}
function nativeFor(c,skin,who){return c?.skin===skin&&c.who===who}
function label(left,right){return left?(right?'both':'peach'):right?'ink':'empty'}
function donor(c){
 return image(c.skin,c.who).then(im=>{
  const out=canvas(),ctx=out.getContext('2d');clipDraw(ctx,im,coordinates[c.skin][c.who].outline,1.1,1.1);
  const data=ctx.getImageData(0,0,461,410), pixels=data.data;
  if(c.skin==='classic'&&c.who==='ink'){
   const line=[[246,180],[258,187],[269,187],[276,184],[286,179],[297,173],[308,167],[319,161],[329,158],[335,158]];
   for(let j=1;j<line.length;j++){let [x0,y0]=line[j-1],[x1,y1]=line[j];for(let x=x0;x<=x1;x++){
    const bound=y0+(x-x0)/(x1-x0)*(y1-y0)-.7;
    for(let y=Math.floor(bound);y<195;y++){const a=(y*461+x)*4+3;pixels[a]=Math.round(pixels[a]*Math.max(0,Math.min(1,(bound-y+.4)/1.2)))}
   }}
  }
  // Refine the upper outline against the actual backdrop colors rather than carrying
  // the source room's wood or dark-blue headboard into a different theme.
  for(let y=87;y<158;y++)for(let x=0;x<461;x++){
   let k=(y*461+x)*4; if(!pixels[k+3])continue;
   const [r,g,b]=[pixels[k],pixels[k+1],pixels[k+2]];
   if(c.skin==='vintage'&&b>r+3&&b>g+2)
    pixels[k+3]=Math.round(pixels[k+3]*Math.max(0,1-(b-r-3)/12));
   else if(c.skin==='classic'&&y<140&&r>195&&g>165)
    pixels[k+3]=Math.round(pixels[k+3]*Math.max(0,1-(g-165)/25));
   else if(c.skin==='modern'&&y<130&&r>170&&g>127&&b>90&&r-g<55)
    pixels[k+3]=Math.round(pixels[k+3]*Math.max(0,1-(g-127)/32));
  }
  ctx.putImageData(data,0,0);return out;
 });
}
async function create(roomSkin,left,right){
 const state=label(left,right);
 const base=await image(roomSkin,state);
 const needsL=left&&!nativeFor(left,roomSkin,'peach'),needsR=right&&!nativeFor(right,roomSkin,'ink');
 if(!needsL&&!needsR)return base;
 const out=canvas(),ctx=out.getContext('2d');ctx.drawImage(base,0,0);ctx.globalCompositeOperation='source-atop';
 const clear=await image(roomSkin,'empty'), target=coordinates[roomSkin], zones=state==='both'?target.clear:target.solo;
 for(const [c,side,needs] of [[left,0,needsL],[right,1,needsR]]){
  if(!needs)continue;
  const layer=await donor(c), origin=coordinates[c.skin][c.who].anchor;
  const wanted=target[side===0?'peach':'ink'].anchor;
  const flip=(c.who==='peach')!==(side===0);
  // Remove the original occupant only above the actual room's raised duvet.
  // The underlying occupied quilt, bed silhouette, and painted furniture remain original.
  clipDraw(ctx,clear,zones[side],4,0);
  const placed=canvas(), pc=placed.getContext('2d');
  pc.translate(...wanted);if(flip)pc.scale(-1,1);pc.translate(-origin[0],-origin[1]);
  pc.drawImage(layer,0,0);
  clipDraw(ctx,placed,zones[side],1.1,0);
 }
 return out;
}
export function loadBedCast(roomSkin,leftCast=null,rightCast=null){
 if(!palettes.includes(roomSkin)||!valid(leftCast)||!valid(rightCast))return Promise.reject(new Error('Invalid bed cast'));
 const id=c=>c?c.skin+'-'+c.who:'none', key=roomSkin+'|'+id(leftCast)+'|'+id(rightCast);
 if(!cache.has(key)){
  const promise=create(roomSkin,leftCast,rightCast).catch(e=>{cache.delete(key);throw e;});cache.set(key,promise);
  if(cache.size>40)cache.delete(cache.keys().next().value);
 }
 return cache.get(key);
}
export {coordinates as bedCastGeometry};
