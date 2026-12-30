/* Handcraft Handle_l/r motion, adapted from kevintngo/handcraft
MIT License
Copyright (c) 2026 Kevin Ngo
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */
import * as THREE from 'three';
// Normalized finger flexion, Handle frames 48..72. Both hands share the timing.
const motion={"index_01": [48, 0, 15, 74, 135, 188, 228, 250, 255, 254, 252, 250, 249], "index_02": [0, 41, 84, 129, 171, 207, 234, 249, 252, 253, 254, 255, 255], "index_03": [0, 41, 85, 130, 173, 209, 237, 252, 255, 254, 252, 250, 249], "middle_01": [54, 0, 35, 94, 149, 196, 231, 251, 255, 254, 251, 249, 247], "middle_02": [0, 34, 80, 126, 169, 205, 232, 247, 250, 251, 253, 254, 255], "middle_03": [0, 43, 88, 133, 175, 211, 237, 252, 255, 254, 250, 246, 244], "ring_01": [238, 142, 43, 0, 83, 160, 217, 248, 255, 253, 246, 239, 233], "ring_02": [0, 10, 62, 113, 160, 199, 228, 245, 248, 249, 251, 253, 255], "ring_03": [0, 44, 90, 135, 176, 212, 238, 252, 255, 254, 250, 245, 242], "pinky_01": [255, 209, 164, 118, 76, 42, 17, 4, 0, 4, 13, 27, 36], "pinky_02": [45, 0, 55, 108, 157, 197, 228, 244, 248, 249, 251, 253, 255], "pinky_03": [0, 45, 92, 136, 178, 212, 238, 252, 255, 254, 251, 248, 244], "thumb_01": [0, 25, 62, 106, 153, 195, 229, 248, 252, 252, 253, 254, 255], "thumb_02": [0, 35, 73, 112, 148, 180, 204, 217, 220, 224, 232, 244, 255]};

// The Chain GLB's Cuff primitive includes the palm, four three-part fingers
// and a two-part thumb per hand. Keep its original UVs, materials and sockets.
// Radius at the palm, in model units. Excludes guards and ornamental shells.
export const handleRadius=Object.freeze({
 longsword:.040,katana:.036,shortsword:.036,falchion:.042,scimitar:.040,
 mace:.038,club:.035,maul:.036,warhammer:.047,quarterstaff:.045,
 wand:.041,ghostwand:.036,bonewand:.033,gravewand:.027
});
function gloveLayout(set){
 const mesh=set.skins.find(m=>m.material.name==='Cuff');
 if(!mesh)return null;
 const geo=mesh.geometry,src=mesh.skeleton;
 const attr=geo.attributes.skinIndex,weights=geo.attributes.skinWeight;
 const ids=[...new Set(geo.index.array)].sort((a,b)=>a-b);
 const hands=['R','L'].map(side=>{
  const hand=set.bone['Hand'+side],index=src.bones.indexOf(hand);
  const verts=ids.filter(i=>attr.getX(i)===index);
  return {hand,index,verts:verts.slice(-1400),count:verts.length,side};
 });
 // Leave a re-exported glove untouched if its segment layout has changed.
 if(hands.some(h=>h.index<0||h.count!==1751||h.verts.some((i,j)=>i!==h.verts[0]+j||weights.getX(i)<.999)))return null;
 return {mesh,geo,src,attr,weights,hands};
}

export function chainGrip(set){
 const layout=gloveLayout(set);
 if(!layout)return null;
 const {mesh,geo,src,attr,weights,hands}=layout;
 const fitted=geo.clone();
 const bones=src.bones.slice(), inverses=src.boneInverses.slice();
 const blend=weights.clone(), indices=attr.clone(), joints=[];
 for(const {hand,index,verts,side} of hands){
  let parent,prev;
  for(let part=0;part<14;part++){
   const finger=Math.floor(part/3),joint=part%3,thumb=finger===4;
   const name=['index','middle','ring','pinky','thumb'][side==='L'&&!thumb?3-finger:finger];
   const x=-.0655+finger*.043;
   const y=[-.129,-.138,-.136,-.127][finger];
   const pivot=thumb?new THREE.Vector3(side==="L"?.086:-.086,joint?-.088:-.041,joint?.052:.018):
     new THREE.Vector3(x,y-(side==='L'?joint*.006+.004:0),[-.012,.045,.077][joint]);
   const bone=new THREE.Bone();
   bone.name='Chain_'+side+'_'+name+'_'+joint;
   bone.position.copy(pivot);
   if(!joint)parent=hand;else bone.position.sub(prev);
   parent.add(bone);parent=bone;prev=pivot;
   const ix=bones.length;
   bones.push(bone);
   inverses.push(new THREE.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z).multiply(inverses[index]));
   // Keep the back of each knuckle attached to the original glove.
   const bind=inverses[index].clone().multiply(mesh.bindMatrix);
   for(let j=0;j<100;j++){
    const i=verts[part*100+j];
    indices.setX(i,ix);
    if(!joint){
     const point=new THREE.Vector3().fromBufferAttribute(geo.attributes.position,i).applyMatrix4(bind);
     const t=THREE.MathUtils.smoothstep(point.z,thumb?-.008:-.021,thumb?.032:.006);
     indices.setY(i,index);
     blend.setXY(i,t,1-t);
    }
   }
   joints.push({bone,finger,root:!joint,pivot,side,thumb,angle:thumb?[.24,.43][joint]:[.44,.64,.71][joint],track:motion[name+'_0'+(joint+1)]});
  }
 }
 const rig=new THREE.Skeleton(bones,inverses);
 fitted.setAttribute('skinIndex',indices);fitted.setAttribute('skinWeight',blend);
 const skins=set.skins.filter(m=>m.skeleton===src);
 let enabled=false,free=0,squeeze=0,delta=0;
 function equip(radius){
  delta=(radius||.040)-.040;
  enable(!!radius);
  free=squeeze=0;
 }
 function enable(on){
  if(enabled===on)return;
  enabled=on;free=squeeze=0;
  set.bone.chainFit=on?{}:null;
  for(const m of skins)m.skeleton=on?rig:src;
  mesh.geometry=on?fitted:geo;
  for(const {bone,root,pivot} of joints){bone.quaternion.identity();if(root)bone.position.copy(pivot);}
 }
 // Calibrated from the two different glove meshes, in hand-local units.
 const knuckleOffset=[.006,0,.001,.007];
 const center=new THREE.Vector3(0,-.118,.04), tilt=new THREE.Quaternion();
 function update(dt,grip,state,time,leftRadius=0,rightGrip=true){
  if(!enabled)return;
  // Keep the sword hand anchored. Open the off hand only as its IK releases.
  const loose=1-Math.min(1,Math.max(0,grip));
  free=Math.min(loose,free+dt*5);
  const active=['atk','guard','parry','skill','fin'].includes(state);
  squeeze+=((active?1:0)-squeeze)*(1-Math.exp(-dt*18));
  const relax=(1-squeeze)*(.068+.038*Math.sin(time*3.1));
  for(const {bone,finger,root,pivot,side,thumb,angle,track} of joints){
   const prop=side==='L'&&leftRadius>0;
   const open=side==='L'?free:(rightGrip?0:1);
   const f=(1-open)*12,k=Math.min(11,Math.floor(f));
   const curl=(track[k]+(track[k+1]-track[k])*(f-k))/255;
   const amount=relax+(1-relax)*open*(.42+.58*(1-curl));
   const hold=1-open;
   const bend=side==='L'?(root?.05:.24):(root?.14:.16);
   bone.rotation.set(thumb?0:angle*amount+(bend+delta*(root?2:4))*hold,thumb?(side==="L"?1:-1)*.18*hold:0,thumb?(side==="L"?1:-1)*angle*amount:0);
   if(prop){
    // The thumb opposes the curled fingers across the outside of the stem.
    const narrow=(.031-leftRadius)/.02;
    if(thumb)bone.rotation.set(root?-.10:.12,root?-.42:-.16,root?-.21:-.34);
    else bone.rotation.x=(root?.065:.23)+narrow*(root?.08:.14);
    if(root){
     bone.position.copy(pivot);
     bone.position.y-=thumb?.004:.018-narrow*.008+knuckleOffset[finger];
     bone.position.z+=thumb?.012:-.009;
    }
    continue;
   }
   if(root){
    // Rotate each knuckle about the handle centre while the wrist follows the arm.
    const slant=set.bone.chainFit[side];
    tilt.identity();
    if(slant)tilt.slerp(slant,hold);
    bone.position.copy(pivot).sub(center);
    bone.position.y-=hold*(thumb?-.025-delta*.55:delta*.7+(side==='L'?.029:.033)+knuckleOffset[finger]);
    if(thumb)bone.position.z+=(.019+delta*.6)*hold;
    else if(side==='L')bone.position.z-=.010*hold;
    bone.position.applyQuaternion(tilt).add(center);
    bone.quaternion.premultiply(tilt);
   }
  }
 }
 return {enable,equip,update,joints};
}
