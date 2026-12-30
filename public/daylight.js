// The room follows the viewer's civil clock, including local timezone changes.
export function lightAt(date){
 const minute=date.getHours()*60+date.getMinutes();
 const ease=t=>t*t*(3-2*t);
 if(minute<360||minute>=1110)return {period:'night',night:1};
 if(minute<390)return {period:'dawn',night:1-ease((minute-360)/30)};
 if(minute<1080)return {period:'day',night:0};
 return {period:'dusk',night:ease((minute-1080)/30)};
}

export function followClock(scene,clock){
 const labels={dawn:'清晨',day:'白天',dusk:'黄昏',night:'夜晚'};
 let timer;
 function update(){
  clearTimeout(timer);
  const now=new Date();
  const {period,night}=lightAt(now);
  scene.dataset.period=period;
  scene.style.setProperty('--night',night.toFixed(4));
  scene.style.setProperty('--twilight',(4*night*(1-night)).toFixed(4));
  const pad=v=>String(v).padStart(2,'0');
  clock.textContent=labels[period]+' · '+pad(now.getHours())+':'+pad(now.getMinutes());
  timer=setTimeout(update,60000-now.getSeconds()*1000-now.getMilliseconds()+20);
 }
 update();
 requestAnimationFrame(()=>requestAnimationFrame(()=>scene.classList.add('clock-ready')));
 window.addEventListener('pageshow',update);
 window.addEventListener('focus',update);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});
}
