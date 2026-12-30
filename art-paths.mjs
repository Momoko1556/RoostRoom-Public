import {canonicalAction} from './public/cast-assets.js';
export const artFolders={
 classic:{room:'春日客厅',number:'1号'},
 modern:{room:'现代轻奢',number:'2号'},
 vintage:{room:'欧式复古奢华',number:'3号'}
};

// Public asset IDs stay stable across changes to the artist-facing layout.
export function artPath(id,asset){
 const {room,number}=artFolders[id];
 if(/^sofa-nap-together(?:-breath)?\.webp$/.test(asset))return 'people/双人/'+number+'/'+asset;
 if(/^people\/((ink|peach)-[a-z0-9-]+\.webp|(ink|peach)-(idle|walk)_4dir\.png)$/.test(asset)){
  const name=asset.slice(7);
  const gender=name.startsWith('peach-')?'女性':'男性';
  const compatibility=name.replace(/^(ink|peach)-([a-z0-9-]+)(\.webp)$/,(all,role,state,ext)=>role+'-'+canonicalAction(state)+ext);
  return 'people/'+gender+'/'+number+'/'+compatibility.replace(/^(ink|peach)-(?=(idle|walk)_4dir\.png$)/,'');
 }
 if(!/^[a-z0-9-]+\.(png|webp)$/.test(asset))throw Error('未知素材 '+asset);
 return 'room/'+room+'/'+asset;
}
