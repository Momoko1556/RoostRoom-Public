// One 1160×550 room, with a recessed alcove and a continuous front floor.
export const W=1160,H=550;
export const handholdFloor=Object.freeze({player:{x:382,y:422},agent:{x:462,y:422}});
export const passage={left:856,right:894,top:287,bottom:535};
export const catTreeX=937;
export const spots={
 desk:[430,316,'在书桌前工作'],window:[465,305,'在窗边看花'],
 sofa:[659,345,'在沙发小憩'],bed:[1025,295,'回卧室睡觉'],
 lamp:[913,287,'在床头灯旁'],bedroom:[1030,390,'在卧室里'],
 fridge:[178,322,'在冰箱找点吃的'],tv:[659,345,'在沙发上玩游戏'],
 tea:[648,415,'在茶几旁'],door:[241,306,'在门口'],
 treadmill:[288,522,'在跑步机旁'],cat:[catTreeX+123,518,'在猫爬架旁']
};
// x,y,width,height and contact-layer depth in shared world coordinates.
// The armrests stop occluding walkers at the front edge of the sofa footprint.
const sofaFrontY=334;
export const artLayers=[
 ['rug',327,315,659,145,1],
 ['cabinet',75,153,110,132,283],
 ['fridge',-24,151,106,138,284],
 ['desk',299,207,142,89,286],
 ['chair-desk',344,214,54,84,298],
 ['side-left',470,145,79,186,329],
 ['side-right',790,206,67,124,329],
 ['sofa',512,178,292,161,328],
 ['sofa-front',512,178,292,161,sofaFrontY],
 ['tea',548,295,211,106,396],
 ['tv',519,406,274,139,536],
 ['treadmill',40,427.4,232,116,543.4],
 ['treadmill-near-rail',40,427.4,232,116,550],
 ['cat-tree',catTreeX,341,120,203,544],
 ['cat-tree-nest-rim',catTreeX,341,120,203,546],
 ['bed',932,133,180,133,265],
 ['lamp',905,149,28,91,239]
];
export const lighting={
 tv:{floor:[507,345,294,87,3],screen:[552,365,207,62,6],table:[548,295,211,106,397]},
 // Wall and floor passes stay behind the nightstand. The linen pass is above bare bedding only.
 lamp:{wall:[885,99,148,155,0],linen:[936,160,116,92,266],floor:[890,230,156,92,3]}
};
export const groundShadows=[
 [372,291,140,16],[46,282,64,13],[656,535,251,17],[655,398,191,19],
 [155,542.4,221,11],[1057,544,111,12],
 [1022,265,178,18],[920,238,39,11],[659,334,268,21]
];
export const props={
 desk:[300,211,140,86,'书桌',[['type','工作'],['desk-play','在书桌打游戏'],['approach','走到书桌旁']]],
 sofa:[518,184,278,136,'沙发',[['sit','休息'],['nap','小睡'],['read','阅读'],['watch','坐下看电视'],['invite','邀请TA一起休息'],['invite:nap','邀请TA一起小睡'],['invite:read','邀请TA一起阅读'],['invite:watch','邀请TA一起看电视']]],
 bed:[938,137,168,126,'床',[['lie','躺下休息'],['invite','邀请TA一起休息'],['approach','走到床边']]],
 lamp:[895,145,43,109,'床头灯',[['toggle-lamp','开关床头灯'],['approach','走到床头灯旁']]],
 fridge:[8,155,76,129,'冰箱',[['fridge-open','打开冰箱'],['approach','走到冰箱旁']]],
 tv:[521,409,270,131,'电视',[['watch','坐到沙发上看电视'],['play','玩游戏'],['toggle-tv','开关电视']]],
 tea:[550,323,207,74,'小茶几',[['drink','喝茶'],['invite','邀请TA喝茶']]],
 window:[439,20,183,159,'窗边',[['approach','走到窗边']]],
 door:[198,73,93,206,'门口',[['online-enter','前往桃源星庭 Online'],['online-setup','星庭通行证设置'],['approach','走到门口']]],
 treadmill:[40,427.4,232,116,'跑步机',[['run','慢跑'],['approach','走到跑步机旁']]],
 cat:[catTreeX,341,120,203,'猫爬架',[['pet-cat','摸摸小猫'],['tease-cat','逗小猫']]],

};
// The invitation button encodes its requested action; the owner's current pose
// may change while the menu is open, and must never rewrite that choice.
export function inviteDetails(spot,key){
 const action=key==='invite'?({sofa:'sit',bed:'lie',tea:'drink'})[spot]:
  spot==='sofa'&&['invite:nap','invite:read','invite:watch'].includes(key)?key.slice(7):null;
 if(!action)return null;
 const text={sit:'要不要一起在沙发上休息一会儿？',nap:'要不要一起在沙发上小睡？',read:'要不要一起在沙发上阅读？',watch:'要不要一起看电视？',lie:'要不要一起在床上休息一会儿？',drink:'我给你倒了杯茶，要不要来沙发上一起喝茶？'}[action];
 return {spot,action,text};
}
export const stations={
 sofa:{x:659,y:345,depth:340,facing:'south'},
 bed:{x:1025,y:250,depth:267,facing:'south'},
 desk:{x:363,y:298,depth:296,facing:'north'},
 fridge:{x:86,y:288,depth:288,facing:'west'},
 tv:{x:659,y:345,depth:340,facing:'south'},
 tea:{x:648,y:414,depth:416,facing:'north'},
 treadmill:{x:194,y:505.8,depth:548.4,facing:'west'},
 cat:{x:catTreeX+123,y:517,depth:545,facing:'west'},

};
// Feet anchors are aligned against the furniture's painted pads, not the hit rectangle.
export const treadmillBelt={x:61.5,y:494.1,w:204,h:22.3,depth:544.4,clip:'polygon(5.2% 0,94.8% 0,100% 100%,0 100%)'};
export const catPerches={
 lower:{x:catTreeX+58.4,y:527.3,depth:545},middle:{x:catTreeX+78.7,y:416.3,depth:545},upper:{x:catTreeX+51.7,y:350.5,depth:545}
};
const couchActions=new Set(['sit','nap','read','watch','play']);
export function furnitureSeat(spot,action,who){
 if(who==='visitor')return null;
 const player=who==='player';
 if(spot==='treadmill'&&action==='run'){
  return {family:'treadmill',floor:{x:194,y:482},mark:{x:194,y:505.8,depth:548.4},facing:'west'};
 }
 if(spot==='cat'&&['pet-cat','tease-cat'].includes(action)){
  // Separate bedside approach points so the two holders never share a single footprint.
  const tease=action==='tease-cat';
  const x=catTreeX+(tease?143:129);
  return player
    ?{family:'cat',floor:{x,y:511},mark:{x,y:511,depth:548},facing:'west'}
    :{family:'cat',floor:{x:catTreeX-11,y:535},mark:{x:catTreeX-(tease?21:14),y:522,depth:549},facing:'east'};
 }
 if(spot==='desk'&&(action==='type'||action==='desk-play')){
  return {family:'desk',floor:{x:363,y:305},mark:{x:player?354:363,y:282,depth:296},facing:'north'};
 }
 if(spot==='fridge'&&action==='eat'){
  return {family:'fridge',floor:{x:107,y:313},mark:{x:107,y:313,depth:313},facing:'south'};
 }
 if(spot==='fridge'&&action==='reach'){
  return {family:'fridge',floor:{x:107,y:313},mark:{x:107,y:313,depth:313},facing:'west'};
 }
 if(((spot==='sofa'||spot==='tv')&&couchActions.has(action))||(spot==='tea'&&action==='drink')){
  const x=player?622:696;
  return {family:'sofa',floor:{x,y:345},mark:{x,y:330,depth:340},facing:'south'};
 }
 if(spot==='bed'&&action==='lie'){
  const x=player?999:1046;
  return {family:'bed',floor:{x,y:295},mark:{x,y:247,depth:267},facing:'south'};
 }
 return null;
}
export const bounds={x:18,y:231,x2:1142,y2:542};
const alcove={left:895,right:1121};
export const obstacles=[
 [76,251,184,282],[475,298,527,329],[792,300,849,328],
 [301,266,440,297],[516,281,800,sofaFrontY],[550,352,757,399],[524,474,788,537],
 [16,251,76,286],[935,246,1109,272],
 [45,496,264,542],[catTreeX+3,505,catTreeX+116,541],
 [bounds.x,bounds.y,alcove.left-1,277],
 [passage.left,bounds.y,passage.right,passage.top-1],[1122,bounds.y,bounds.x2,passage.top-1]
];
export const walkable=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=bounds.x&&x<=bounds.x2&&y>=bounds.y&&y<=bounds.y2&&
 !obstacles.some(([l,t,r,b])=>x>=l&&x<=r&&y>=t&&y<=b);
export const nearestSpot=(x,y)=>{
 const d=key=>Math.hypot(x-spots[key][0],y-spots[key][1]);
 return Object.keys(spots).reduce((a,b)=>d(a)<=d(b)?a:b);
};
// Segment/rectangle clipping avoids cutting across a furniture corner even at high frame skips.
const straight=(a,b)=>{
 if(!walkable(a.x,a.y)||!walkable(b.x,b.y))return false;
 return !obstacles.some(([l,t,r,d])=>{
  let enter=0,exit=1;
  for(const [from,to,min,max] of [[a.x,b.x,l,r],[a.y,b.y,t,d]]){
   const delta=to-from;
   if(delta===0){if(from<min||from>max)return false;continue;}
   const p=(min-from)/delta,q=(max-from)/delta;
   enter=Math.max(enter,Math.min(p,q));exit=Math.min(exit,Math.max(p,q));
   if(enter>exit)return false;
  }
  return true;
 });
};
export function route(a,b){
 if(!walkable(b.x,b.y))return [];
 if(!walkable(a.x,a.y)||straight(a,b))return [a,b];
 const step=14,grid=[];
 for(let y=bounds.y;y<=bounds.y2;y+=step)for(let x=bounds.x;x<=bounds.x2;x+=step)if(walkable(x,y))grid.push({x,y});
 const key=({x,y})=>x+':'+y, cells=new Map(grid.map(p=>[key(p),p]));
 const open=[],prev=new Map(),cost=new Map(),costTo=p=>Math.hypot(p.x-b.x,p.y-b.y);
 for(const n of grid)if(Math.hypot(a.x-n.x,a.y-n.y)<step*3&&straight(a,n)){
  open.push(n);prev.set(key(n),a);cost.set(key(n),Math.hypot(a.x-n.x,a.y-n.y));
 }
 while(open.length){
  open.sort((x,y)=>(cost.get(key(x))+costTo(x))-(cost.get(key(y))+costTo(y)));
  const cur=open.shift(),curKey=key(cur);
  if(straight(cur,b)){
   const raw=[b,cur];while(raw.at(-1)!==a)raw.push(prev.get(key(raw.at(-1))));
   raw.reverse();
   const smooth=[a];
   for(let i=1;i<raw.length;){let j=raw.length-1;while(j>i&&!straight(smooth.at(-1),raw[j]))j--;smooth.push(raw[j]);i=j+1;}
   return smooth;
  }
  for(const [dx,dy] of [[step,0],[-step,0],[0,step],[0,-step],[step,step],[-step,step],[step,-step],[-step,-step]]){
   const n=cells.get(key({x:cur.x+dx,y:cur.y+dy}));if(!n||!straight(cur,n))continue;
   const k=key(n),v=cost.get(curKey)+Math.hypot(dx,dy);if(v>=(cost.get(k)??Infinity))continue;
   cost.set(k,v);prev.set(k,cur);if(!open.includes(n))open.push(n);
  }
 }
 return [];
}

// Drawn feedback only. Large accessible hit rectangles in props remain unchanged.
export const fixtureOutlines={
 'desk':'M395 208L420 212L420 216L428 217L440 228L434 233L436 256L430 276L432 295L428 293L424 277L427 251L424 251L422 259L422 281L417 275L416 243L400 247L382 244L372 248L358 244L341 247L324 243L322 277L320 281L317 278L314 280L312 293L307 294L310 277L304 256L306 233L300 229L312 217L375 216Z',
 'sofa':'M655 180L719 196L754 196L778 209L781 223L774 239L792 244L801 251L801 258L787 265L791 293L783 302L785 315L778 323L778 328L782 330L779 337L772 337L768 332L768 316L762 311L755 311L752 320L744 319L741 313L680 313L663 318L636 313L575 313L571 320L565 320L561 311L554 311L548 315L546 334L535 336L533 330L538 325L531 316L533 304L524 291L529 266L516 259L515 251L526 243L542 239L535 224L537 210L558 197L602 195Z',
 'bed':'M1020 134L1072 152L1079 159L1081 190L1098 210L1110 233L1111 243L1094 258L1092 265L1086 263L1083 255L1077 254L957 254L954 263L948 265L944 256L933 248L932 231L952 199L962 190L965 158L974 151Z',
 'lamp':'M918 150L924 152L928 167L928 173L921 175L921 191L930 192L933 197L930 239L926 216L920 219L911 217L911 232L907 238L905 197L908 192L917 191L917 175L909 170L913 154Z',
 'fridge':'M31 153L61 153L67 155L72 163L73 274L68 286L24 286L19 279L19 167L22 158Z',
 'fridge-open':'M31 153L62 153L71 160L73 276L68 285L25 285L21 280L2 288L0 222L4 217L20 213L21 163Z',
 'tv':'M552 408L761 408L763 480L740 484L774 485L790 493L790 496L782 498L784 528L778 535L780 542L773 543L760 526L686 528L661 532L551 526L540 543L533 543L533 534L527 526L530 499L522 493L538 485L573 484L549 480L549 410Z',
 'tea':'M660 296L675 305L676 310L681 305L691 304L695 310L689 322L691 325L706 320L720 321L728 328L755 336L756 344L748 349L745 357L740 358L741 370L734 383L738 391L737 399L731 399L727 391L728 366L724 361L717 368L719 380L716 383L710 376L710 362L679 363L663 368L597 362L595 378L589 383L589 368L583 361L579 366L580 391L576 399L570 399L568 393L573 382L566 369L568 359L562 357L559 349L551 344L551 338L562 331L595 326L599 321L629 324L629 314L622 307L630 306L639 315L646 304Z',
 window:'M304 146C305 116 303 87 324 63C350 34 405 19 465 19C530 19 584 37 609 68C624 85 625 109 625 147C622 161 609 166 598 163L592 242H333L327 164C315 167 306 159 304 146Z',
 treadmill:'M40.0 520.5L46.5 512.6L51.9 483.9L50.6 469.5L43.4 451.7L42.7 446.6L45.1 441.4L53.0 437.0L56.4 429.8L59.4 427.4L61.8 427.4L65.9 432.2L73.8 436.3L76.2 439.7L77.5 446.6L87.4 451.7L148.5 452.0L161.8 453.4L165.9 459.9L164.9 487.3L166.6 490.0L252.6 491.0L258.4 496.9L272.0 518.4L269.6 525.9L269.6 534.2L264.8 537.6L263.1 542.4L260.4 543.4L254.3 542.4L252.6 538.3L248.1 535.9L237.9 534.8L205.1 536.9L169.0 536.2L157.0 539.3L136.9 535.9L115.4 537.2L72.1 534.8L61.8 536.2L57.7 538.3L56.0 542.4L50.2 543.4L46.5 541.3L45.8 537.6L41.7 534.2L42.0 527.7ZM62.2 492.8L62.5 496.5L68.0 489.7L73.8 488.0L74.5 485.6L71.4 473.3L64.6 473.6ZM76.2 459.2L79.2 468.1L150.5 468.5L154.3 470.9L156.3 476.0L155.3 489.7L157.0 490.0L158.4 487.6L158.4 462.0L155.0 457.9L86.7 457.5L79.6 454.8L79.2 457.5ZM80.3 473.9L83.0 484.5L86.7 490.0L148.2 490.0L148.2 478.7L147.1 475.6L144.1 473.9Z',
 cat:'M997.0 513.1L1003.4 504.7L1012.5 500.4L1022.8 498.0L1023.2 494.8L1024.0 375.1L1022.8 368.8L1024.0 367.6L1020.8 369.2L1007.7 364.0L1004.9 355.7L1005.7 350.5L1009.3 346.6L1015.7 343.8L1038.7 341.0L1072.1 341.8L1088.8 346.2L1092.8 350.5L1093.6 355.3L1092.0 362.4L1088.0 365.6L1080.4 367.6L1074.5 366.4L1063.0 370.7L1058.2 369.5L1051.8 371.1L1045.9 369.5L1036.3 370.7L1035.5 412.4L1036.3 413.2L1043.9 408.8L1055.4 406.4L1085.2 405.2L1108.3 408.8L1112.2 410.8L1116.6 416.3L1115.4 427.8L1109.1 431.8L1104.7 433.0L1099.5 432.2L1093.6 434.6L1092.8 441.3L1092.8 499.2L1105.1 504.0L1112.2 511.9L1110.6 524.2L1104.3 532.9L1104.3 535.7L1107.5 537.3L1107.5 540.8L1104.7 544.0L1101.1 543.6L1098.7 540.4L1096.7 532.9L1094.7 532.1L1070.9 535.3L1061.4 534.1L1056.2 536.5L1047.9 534.1L1035.9 535.3L1010.9 532.1L1008.9 533.7L1005.7 542.4L1001.4 543.2L998.6 536.9L1002.2 534.9L1002.2 531.3L998.2 524.6ZM1035.1 452.8L1035.1 496.0L1057.8 494.8L1080.0 496.4L1080.4 441.3L1079.3 436.2L1076.5 436.9L1072.1 435.0L1063.0 436.2L1054.6 433.4L1047.5 435.0L1035.9 430.6Z',
 door:'M191 77L296 77L293 86L292 278L195 278L194 86Z',
};
