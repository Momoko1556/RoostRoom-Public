import {normalizeCast,resolveCast} from './character-profiles.js';
import {skinAsset} from './skins.js';

// Role slots are independent. The visual selection is never the participant identity.
const roles=[['agent','Agent'],['owner','主人']];
const genders=[['ink','男'],['peach','女']];
const styles=[['theme','随房间风格'],['classic','春日客厅'],['modern','现代轻奢'],['vintage','欧式复古']];
export function mountCharacterPicker(form){
 const doc=form.ownerDocument;
 const root=form.querySelector('#cast-settings');
 const make=(tag,cls,content)=>{const el=doc.createElement(tag);if(cls)el.className=cls;if(content)el.textContent=content;return el;};
 const controls=new Map();
 let skin='classic';
 const setPreview=(preview,value,kind)=>{
  const {skin:theme,who}=resolveCast(value,skin,kind);
  preview.style.backgroundImage='url("'+skinAsset(theme,'/paint/people/'+who+'-idle_4dir.png')+'")';
 };
 for(const [kind,title] of roles){
  const target=root.querySelector('[data-cast-kind="'+kind+'"]');
  const panel=make('fieldset','cast-picker');
  panel.append(make('legend','','角色性别'));
  const genderRow=make('div','cast-genders');
  const genderInputs=new Map(), cards=new Map();
  for(const [who,caption] of genders){
   const label=make('label','cast-gender');
   const input=make('input');input.type='radio';input.name=kind+'CastGender';input.value=who;
   label.append(input,make('span','',caption));genderRow.append(label);genderInputs.set(who,input);
  }
  panel.append(genderRow,make('div','cast-picker-caption','选择'+title+'形象'));
  const grid=make('div','cast-card-grid');
  for(const [family,caption] of styles){
   for(const [who,gender] of genders){
    const value=family+'-'+who;
    const label=make('label','cast-card');
    const input=make('input');input.type='radio';input.name=kind+'Cast';input.value=value;
    const preview=make('span','cast-preview');preview.setAttribute('aria-hidden','true');
    const name=make('span','cast-card-title',caption);
    const hint=make('small','cast-card-hint', family==='theme'?'自动切换':gender+'性角色');
    label.append(input,preview,name,hint);grid.append(label);cards.set(value,{input,label,preview});
   }
  }
  panel.append(grid);target.append(panel);
  function select(value){
   value=normalizeCast(value,kind);
   const [,who]=value.split('-');
   genderInputs.get(who).checked=true;
   for(const [id,card] of cards){
    const matches=id.endsWith('-'+who);
    card.label.hidden=!matches;
    card.input.disabled=!matches;
    card.input.checked=id===value;
    if(matches)setPreview(card.preview,id,kind);
   }
  }
  function get(){
   for(const [id,{input}] of cards){if(input.checked)return id;}
   return normalizeCast(null,kind);
  }
  for(const [who,input] of genderInputs)input.addEventListener('change',()=>{if(input.checked)select(get().split('-')[0]+'-'+who);});
  controls.set(kind,{select,get,refresh:()=>{for(const [id,c] of cards){if(!c.label.hidden)setPreview(c.preview,id,kind);}}});
  select(null);
 }
 form.addEventListener('change',e=>{
  if(e.target.name==='skin'&&e.target.checked){skin=e.target.value;controls.forEach(c=>c.refresh());}
 });
 return {
  set(room={}){skin=room.skin||'classic';for(const [kind,c] of controls)c.select(room[kind+'Cast']);},
  get(){return {agentCast:controls.get('agent').get(),ownerCast:controls.get('owner').get()};}
 };
}
