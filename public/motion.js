// Coordinates are room units, not screen pixels. Resize does not change speed.
export const WALK_SPEED=112;
export const DEPTH_SPEED=.77;
export const STRIDE=82;
export const POSE_MS=540;
const dist=(a,b)=>Math.hypot(b.x-a.x,(b.y-a.y)/DEPTH_SPEED);
export const direction=(dx,dy,previous='south')=> Math.abs(dx)+Math.abs(dy)<.01?previous:Math.abs(dx)>=Math.abs(dy)/DEPTH_SPEED?dx<0?'west':'east':dy<0?'north':'south';
export function trajectory(points){
 let length=0;
 const segments=[];
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],d=dist(a,b);
  if(d>=.01){segments.push({a,b,first:length,last:length+d,d});length+=d;}
 }
 return {points,segments,length,duration:length/WALK_SPEED*1000};
}
export function atProgress(path,fraction){
 const distance=path.length*Math.min(1,Math.max(0,fraction));
 const s=path.segments.find(s=>distance<s.last)??path.segments.at(-1);
 if(!s)return {...path.points[0],facing:null,distance:0};
 if(fraction>=1)return {x:s.b.x,y:s.b.y,facing:direction(s.b.x-s.a.x,s.b.y-s.a.y),distance};
 const t=(distance-s.first)/s.d;
 return {x:s.a.x+(s.b.x-s.a.x)*t,y:s.a.y+(s.b.y-s.a.y)*t,facing:direction(s.b.x-s.a.x,s.b.y-s.a.y),distance};
}
export const smooth=t=>t*t*(3-2*t);
