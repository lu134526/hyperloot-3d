import * as T from 'three';
import {chainGrip,handleRadius} from './grip.js?v=grip1';
// Makes one .glb of the character on screen: one skeleton, with the movements that fit what he holds. The same work as tools/compose.py, but in the browser.
const PIECES = ['chest', 'hands', 'feet', 'waist', 'head'], EXTRAS = ['face', 'eyes', 'ring', 'neck', 'weapon', 'left'], PATHS = ['translation', 'rotation', 'scale'];
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, KIND = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, CODE = new Map(Object.entries(KIND).map(([k, v]) => [v, +k]));

class Glb {
  constructor(data) { const d = new DataView(data), n = d.getUint32(12, true); this.j = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, n))); this.bin = new Uint8Array(data, 28 + n); this.done = new Map(); }
  read(i) {
    if (this.done.has(i)) return this.done.get(i);
    const a = this.j.accessors[i], v = this.j.bufferViews[a.bufferView], T = KIND[a.componentType], step = T.BYTES_PER_ELEMENT * SIZE[a.type], start = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || step, raw = new Uint8Array(step * a.count);
    for (let k = 0; k < a.count; k++) raw.set(this.bin.subarray(start + k * stride, start + k * stride + step), k * step);
    const out = new T(raw.buffer); this.done.set(i, out); return out;
  }
}
// ---- matrices, by columns as in glTF
const mul = (a, b) => { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o.push(a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]); return o; };
function place(n) {
  if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, ...t, 1];
}
function invert(m) {
  const [a, d, g, , b, e, h, , c, f, i] = m, q = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const r = [(e * i - f * h) / q, (f * g - d * i) / q, (d * h - e * g) / q, 0, (c * h - b * i) / q, (a * i - c * g) / q, (b * g - a * h) / q, 0, (b * f - c * e) / q, (c * d - a * f) / q, (a * e - b * d) / q, 0];
  return [...r, ...[0, 1, 2].map((k) => -(r[k] * m[12] + r[4 + k] * m[13] + r[8 + k] * m[14])), 1];
}
const close = (a, b, by) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!(Math.abs(a[i] - b[i]) <= by)) return false; return true; };
const same = (a, b) => { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((q) => q in b); };
const once = (items, x) => { const s = JSON.stringify(x), i = items.findIndex((q) => JSON.stringify(q) === s); return i < 0 ? items.push(x) - 1 : i; };

class Character {
  bones = []; index = new Map(); parts = []; size = 0; views = []; accessors = []; seen = new Map(); known = new Map(); materials = []; textures = []; images = []; samplers = []; extensions = new Set(); meshes = new Map();
  // ---- bones: the same bone in two pieces becomes one, if it really is the same
  addBones(glb, kind, root, tail) {
    const j = glb.j, to = {}, moves = {};
    for (const a of j.animations || []) for (const c of a.channels) { const s = a.samplers[c.sampler]; ((moves[c.target.node] ||= {})[a.name] ||= {})[c.target.path] = [s.input, s.output]; }
    const walk = (i, parent) => {
      const n = j.nodes[i]; if ('mesh' in n) return; const mine = {}; for (const [clip, paths] of Object.entries(moves[i] || {})) { mine[clip] = {}; for (const [p, [t, v]] of Object.entries(paths)) mine[clip][p] = [glb.read(t), glb.read(v)]; }
      let name = n.name.endsWith(tail) ? n.name.slice(0, -tail.length) : n.name, old = this.index.get(name);
      if (old !== undefined) { const o = this.bones[old]; if (!(o.parent === parent && close(place(o.node), place(n), 1e-4) && same(o.moves, mine) && Object.keys(mine).every((c) => same(o.moves[c], mine[c]) && Object.keys(mine[c]).every((p) => close(o.moves[c][p][1], mine[c][p][1], 2e-3))))) { name += `_${kind}`; old = undefined; } }
      if (old === undefined) { old = this.bones.push({ name, parent, node: n, world: parent === null ? place(n) : mul(this.bones[parent].world, place(n)), moves: mine }) - 1; this.index.set(name, old); }
      to[i] = old; for (const c of n.children || []) walk(c, old);
    };
    for (const c of j.nodes[root].children || []) walk(c, null); return to;
  }
  // ---- data: the same bytes are kept once
  view(raw, target = 0) {
    let h = 2166136261 ^ target; for (let i = 0; i < raw.length; i++) h = Math.imul(h ^ raw[i], 16777619); const key = `${h}/${raw.length}/${target}`, l = this.seen.get(key) || []; this.seen.set(key, l);
    for (const [i, was] of l) if (was.every((b, k) => b === raw[k])) return i;
    const v = { buffer: 0, byteOffset: this.size, byteLength: raw.length }, pad = -raw.length & 3; if (target) v.target = target; this.parts.push(raw, new Uint8Array(pad)); this.size += raw.length + pad; const i = this.views.push(v) - 1; l.push([i, raw]); return i;
  }
  store(data, type, target, limits) {
    const w = SIZE[type], a = { bufferView: this.view(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), target), componentType: CODE.get(data.constructor), count: data.length / w, type };
    if (limits) { a.min = Array(w).fill(Infinity); a.max = Array(w).fill(-Infinity); for (let i = 0; i < data.length; i++) { const k = i % w; if (data[i] < a.min[k]) a.min[k] = data[i]; if (data[i] > a.max[k]) a.max[k] = data[i]; } }
    const key = JSON.stringify(a); if (!this.known.has(key)) this.known.set(key, this.accessors.push(a) - 1); return this.known.get(key);
  }
  material(glb, i) {
    const j = glb.j, m = structuredClone(j.materials[i]);
    const fix = (o) => { for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (!k.endsWith('Texture')) { fix(v); continue; } const t = { ...j.textures[v.index] }, img = j.images[t.source], b = j.bufferViews[img.bufferView], at = b.byteOffset || 0;
      t.source = once(this.images, { bufferView: this.view(glb.bin.slice(at, at + b.byteLength)), mimeType: img.mimeType }); if ('sampler' in t) t.sampler = once(this.samplers, j.samplers[t.sampler]); v.index = once(this.textures, t);
    } };
    fix(m); for (const e of j.extensionsUsed || []) this.extensions.add(e); return once(this.materials, m);
  }
  // ---- meshes: everything becomes skin of the one skeleton
  addMesh(part, glb, i, joints, bone, at) {
    for (const p of glb.j.meshes[i].primitives) {
      const d = {}; for (const [k, v] of Object.entries(p.attributes)) d[k] = glb.read(v); const n = d.POSITION.length / 3;
      if (joints) d.JOINTS_0 = Uint16Array.from(d.JOINTS_0, (x) => joints[x]);
      else { // a hard thing on a socket
        const r = invert(at), P = new Float32Array(n * 3), N = new Float32Array(n * 3), J = new Uint16Array(n * 4), G = new Float32Array(n * 4);
        for (let v = 0; v < n * 3; v += 3) {
          const [x, y, z] = d.POSITION.subarray(v, v + 3), [a, b, c] = d.NORMAL.subarray(v, v + 3), q = [0, 1, 2].map((k) => r[k * 4] * a + r[k * 4 + 1] * b + r[k * 4 + 2] * c), l = Math.hypot(...q) || 1;
          for (let k = 0; k < 3; k++) { P[v + k] = at[k] * x + at[4 + k] * y + at[8 + k] * z + at[12 + k]; N[v + k] = q[k] / l; }
        }
        for (let v = 0; v < n; v++) { J[v * 4] = bone; G[v * 4] = 1; } Object.assign(d, { POSITION: P, NORMAL: N, JOINTS_0: J, WEIGHTS_0: G });
      }
      const q = { attributes: {}, material: this.material(glb, p.material) }, shade = d.COLOR_0 && glb.j.accessors[p.attributes.COLOR_0].type;
      for (const [k, kind] of [['POSITION', 'VEC3'], ['NORMAL', 'VEC3'], ['TEXCOORD_0', 'VEC2'], ['COLOR_0', shade], ['JOINTS_0', 'VEC4'], ['WEIGHTS_0', 'VEC4']]) if (d[k]) q.attributes[k] = this.store(d[k], kind, 34962, k === 'POSITION');
      if(joints && glb.j.materials[p.material].name==='Cuff')this.cuff={d,q,indices:glb.read(p.indices)};
      if ('indices' in p) q.indices = this.store(glb.read(p.indices), 'SCALAR', 34963); if (!this.meshes.has(part)) this.meshes.set(part, []); this.meshes.get(part).push(q);
    }
  }
  addPiece(glb, kind, variant) {
    const j = glb.j, root = j.scenes[0].nodes.find((i) => j.nodes[i].name === variant), to = this.addBones(glb, kind, root, `__${variant}`);
    for (const i of j.nodes[root].children || []) {
      const n = j.nodes[i]; if (!('mesh' in n)) continue; const skin = j.skins[n.skin], joints = skin.joints.map((x) => to[x]), bind = glb.read(skin.inverseBindMatrices);
      joints.forEach((b, k) => { if (!close(bind.subarray(k * 16, k * 16 + 16), invert(this.bones[b].world), 1e-3)) throw new Error(`${kind}: ${this.bones[b].name} stands elsewhere`); }); // the merged skeleton must stand exactly as this piece was made
      this.addMesh('Character', glb, n.mesh, joints);
    }
  }
  addExtra(part, glb, socket) {
    const bone = this.index.get(socket), walk = (i, m) => { const n = glb.j.nodes[i]; m = mul(m, place(n)); if ('mesh' in n) this.addMesh(part, glb, n.mesh, null, bone, m); for (const c of n.children || []) walk(c, m); }; for (const i of glb.j.scenes[0].nodes) walk(i, this.bones[bone].world);
  }
  // ---- movements
  length(clip) { let l = 0; for (const b of this.bones) for (const [t] of Object.values(b.moves[clip] || {})) l = Math.max(l, t[t.length - 1]); return l; }
  movement(clip, over, hide, armed) {
    const tracks = [], end = this.length(clip), again = over ? Math.max(1, Math.round(this.length(over) / end)) : 1; if (!end) throw new Error(`no movement ${clip}`);
    this.bones.forEach((b, i) => {
      const top = (over && b.moves[over]) || {};
      for (const path of PATHS) {
        const src = top[path] || b.moves[clip]?.[path]; if (!src) continue; let [t, v] = src;
        if (again > 1 && !top[path]) { const w = v.length / t.length, T = [...t], V = [...v]; for (let k = 1; k < again; k++) { for (const x of src[0].subarray(1)) T.push(k * end + x); V.push(...src[1].subarray(w)); } t = Float32Array.from(T); v = Float32Array.from(V); } // a short loop under a longer one is played more than once
        tracks.push([i, path, t, v]);
      }
      if (armed && (b.name === 'WeaponSocket' || b.name === 'BookSocket')) tracks.push([i, 'scale', new Float32Array([0, Math.max(end * again, 1 / 30)]), new Float32Array(6).fill(hide ? .001 : 1)]);
    });
    return tracks;
  }
  save(moves) {
    const nodes = this.bones.map((b) => ({ name: b.name, ...Object.fromEntries([...PATHS, 'matrix'].filter((k) => k in b.node).map((k) => [k, b.node[k]])) })), scene = []; this.bones.forEach((b, i) => { if (b.parent === null) scene.push(i); else (nodes[b.parent].children ||= []).push(i); });
    if (scene.length !== 1) throw new Error('the pieces do not share one root'); const skin = { inverseBindMatrices: this.store(Float32Array.from(this.bones.flatMap((b) => invert(b.world))), 'MAT4'), joints: this.bones.map((_, i) => i), skeleton: scene[0] }, meshes = [];
    for (const [name, primitives] of this.meshes) { scene.push(nodes.length); nodes.push({ name, mesh: meshes.push({ name, primitives }) - 1, skin: 0 }); }
    const animations = Object.entries(moves).map(([name, tracks]) => { const a = { name, channels: [], samplers: [] }; for (const [node, path, t, v] of tracks) a.channels.push({ sampler: a.samplers.push({ input: this.store(t, 'SCALAR', 0, true), output: this.store(v, path === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' }) - 1, target: { node, path } }); return a; });
    const j = { asset: { version: '2.0', generator: 'hyperloot-3d' }, scene: 0, scenes: [{ nodes: scene }], nodes, meshes, skins: [skin], animations, materials: this.materials, accessors: this.accessors, bufferViews: this.views, buffers: [{ byteLength: this.size }] };
    for (const [k, v] of Object.entries({ textures: this.textures, images: this.images, samplers: this.samplers, extensionsUsed: [...this.extensions].sort() })) if (v.length) j[k] = v;
    let text = new TextEncoder().encode(JSON.stringify(j)); const room = new Uint8Array(text.length + (-text.length & 3)).fill(32); room.set(text); text = room; const words = (...l) => Uint32Array.from(l);
    return new Blob([words(0x46546C67, 2, 28 + text.length + this.size, text.length, 0x4E4F534A), text, words(this.size, 0x004E4942), ...this.parts], { type: 'model/gltf-binary' });
  }
}
// look: the id of every piece and thing. list: the lists of wardrobe.json by kind. variant(kind): which body of the file
export async function compose(look, list, withLeftHand, variant) {
  const item = (k) => list[k].find((o) => o.id === look[k]), get = async (f) => { const q = await fetch(`../models/${f}?v=grip1`); if (!q.ok) throw new Error(f); return new Glb(await q.arrayBuffer()); }, extras = EXTRAS.filter((k) => look[k] !== 'none' && !(k === 'eyes' && item('face').ownEyes));
  const files = await Promise.all([...PIECES, ...extras].map((k) => get(item(k).file))), c = new Character();
  PIECES.forEach((k, i) => c.addPiece(files[i], k, variant(k))); extras.forEach((k, i) => c.addExtra({ weapon: 'Weapon', left: 'LeftHand' }[k] || 'Character', files[PIECES.length + i], item(k).socket));
  const hold = look.weapon === 'none' ? '' : item('weapon').moves, arm = look.left === 'none' ? '' : item('left').moves, hit = (arm && withLeftHand[hold]) || hold, made = {};
  for (const name of ['Idle', 'Walk', 'Run', 'Sit', 'Dance']) { const away = ['Run', 'Sit', 'Dance'].includes(name); made[name] = c.movement(name + (away || !hold ? '' : `_${hold}`), arm && name !== 'Dance' ? `Left_${arm}_${name}` : '', away, !!hold); }
  for (const n of [1, 2, 3]) made[`Attack_${n}`] = c.movement(`Attack${hit ? `_${hit}` : ''}_${n}`, arm ? `Left_${arm}_Attack` : '', false, !!hold);
  bakeHands(c,made,look,hold,arm?item('left').socket:null);
  return c.save(made);
}
// Evaluate the same hand solver on a private skeleton, never the live viewer.
function bakeHands(c, made, look, hold, socket) {
 const nodes=c.bones.map(b=>{
   const o=new T.Bone(); o.name=b.name;
   new T.Matrix4().fromArray(place(b.node)).decompose(o.position,o.quaternion,o.scale);
   return o;
 });
 const bone=Object.fromEntries(nodes.map(o=>[o.name,o]));
 c.bones.forEach((b,i)=>{if(b.parent!=null)nodes[b.parent].add(nodes[i]);});
 const src=new T.Skeleton(nodes.slice(),c.bones.map(b=>new T.Matrix4().fromArray(invert(b.world))));
 if(!c.cuff)throw Error('Missing glove mesh');
 const {d,q,indices}=c.cuff;
 const geo=new T.BufferGeometry();
 geo.setIndex(new T.BufferAttribute(indices,1));
 for(const [key,k,n] of [['position','POSITION',3],['skinIndex','JOINTS_0',4],['skinWeight','WEIGHTS_0',4]])
   geo.setAttribute(key,new T.BufferAttribute(d[k],n));
 const skin={geometry:geo,material:{name:'Cuff'},skeleton:src,bindMatrix:new T.Matrix4()};
 const rig=chainGrip({bone,skins:[skin]});
 if(!rig||rig.joints.length!==28)throw Error('Unsupported glove topology');
 const glove={rig,bone},on=[{leftBones:bone}],me={...look},held={};
 let clock=0;
 const free=()=>['Run','Sit','Dance'].includes(me.move);
 const leftFit={
 pan:[.022,[.698,.698,.16],[0,0,0]],
 marshmallow:[.014,[.666,.723,.183],[0,-.002,0]],
 'blitmap-rose':[.024,[.698,.698,.16],[0,0,0]],
 shield:[.018,[.96,.11,.23],[.008,.163,.046]]
};
// Restore sampled tracks even when the mixer skips a constant keyframe.
const armRest=new Map();
function restoreArm(){
 for(const [joint,q] of armRest)joint.quaternion.copy(q);
 armRest.clear();
}
const inward=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.PI);
const guardLift=new T.Quaternion().setFromEuler(new T.Euler(-.39,-.54,0,"YXZ"));
const shieldBasis=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(
 new T.Vector3(.8251,.13055,-.54969),new T.Vector3(-.09737,.99124,.08927),
 new T.Vector3(.55653,-.02013,.83058))).invert();
const shieldUpright=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),.185).multiply(shieldBasis);
function poseLeft(shield){
 for(const part of on){
  if(!part.leftBones){
   part.leftBones={};
   part.body.traverse(o=>{if(o.isBone)part.leftBones[o.name.split('__')[0]]=o});
  }
  const b=part.leftBones;
  for(const key of shield?['ShoulderL','ElbowL']:['HandL']){
   const joint=b[key];if(!joint)continue;
   armRest.set(joint,joint.quaternion.clone());
   if(key==='ShoulderL')joint.quaternion.premultiply(guardLift);
   else if(key==='ElbowL')joint.rotateX(.53);
   else joint.quaternion.multiply(inward);
  }
 }
}
function alignProp(fit){
 const prop=held.left,socket=prop.parent;
 const axis=new T.Vector3(...fit[1]).normalize().applyQuaternion(socket.quaternion);
 const target=new T.Vector3(Math.sign(axis.x)||1,0,0);
 const inv=socket.quaternion.clone().invert();
 prop.quaternion.copy(inv).multiply(new T.Quaternion().setFromUnitVectors(axis,target)).multiply(socket.quaternion);
 if(prop.userData.leftId==='shield'){
  // The alpha silhouette is rotated inside the rectangular shield mesh.
  // Align the visible tip with the crest and anchor the upper strap.
  const body=glove.bone.Body;
  const local=socket.getWorldQuaternion(new T.Quaternion()).invert();
  const forward=body.getWorldDirection(new T.Vector3());
  prop.quaternion.copy(local).multiply(new T.Quaternion().setFromAxisAngle(
   new T.Vector3(0,1,0),Math.atan2(forward.x,forward.z))).multiply(shieldUpright);
 }else prop.quaternion.premultiply(inv.clone().multiply(inward).multiply(socket.quaternion));
 prop.position.set(0,-.119,.043).sub(socket.position).applyQuaternion(inv)
  .sub(new T.Vector3(...fit[2]).applyQuaternion(prop.quaternion));
}
function updateHands(dt,hold){
 const {bone,rig}=glove;
 const fit=held.left&&me.move!=='Dance'&&leftFit[held.left.userData.leftId];
 if(fit){
  poseLeft(held.left.userData.leftId==='shield');
  alignProp(fit);
 }
 if(!rig)return;
 rig.enable(true);
 const rightGrip=!!handleRadius[me.weapon]&&!free();
 const two=rightGrip&&me.left==='none'&&['Longsword','Hammer','Staff'].includes(hold);
 for(const side of ['L']){
  const hand=bone['Hand'+side],q=hand.quaternion;
  const twist=new T.Quaternion(0,q.y,0,q.w).normalize();
  const bend=q.angleTo(twist),limit=side==='L'&&!two?.38:.67;
  if(bend>limit && me.left==='none'){
   const old=q.clone();
   armRest.set(hand,old);
   q.slerp(twist,1-limit/bend);
   const delta=q.clone().invert().multiply(old);
   bone.chainFit[side]=delta;
  }else bone.chainFit[side]=null;
 }
 rig.update(dt,(two||fit)?1:0,me.move==='Attack'?'atk':'idle',clock,fit?fit[0]:0,rightGrip);
}

 if(socket){
   held.left=new T.Object3D();held.left.userData.leftId=look.left;
   bone[socket].add(held.left);
 }
 rig.enable(true);
 for(const [attr,key] of [['skinIndex','JOINTS_0'],['skinWeight','WEIGHTS_0']])
   q.attributes[key]=c.store(skin.geometry.attributes[attr].array,'VEC4',34962);
 const first=nodes.length;
 for(const {bone:o} of rig.joints){
   const parent=nodes.indexOf(o.parent);
   if(parent<0)throw Error('Unknown joint parent');
   const node={translation:o.position.toArray()};
   c.bones.push({name:o.name,parent,node,world:mul(c.bones[parent].world,place(node)),moves:{}});
   nodes.push(o);
 }
 const rest=nodes.slice(0,first).map(o=>[o.position.clone(),o.quaternion.clone(),o.scale.clone()]);
 const keys={translation:'position',rotation:'quaternion',scale:'scale'};
 for(const [name,tracks] of Object.entries(made)){
   me.move=name.split('_')[0];
   rig.equip(handleRadius[me.weapon]);rig.enable(true);
   const duration=Math.max(...tracks.map(a=>a[2].at(-1)));
   const steps=Math.ceil(duration*30),times=Float32Array.from({length:steps+1},(_,i)=>duration*i/steps);
   const samples=tracks.map(([i,p,t,v])=>{
     const Interp=p==='rotation'?T.QuaternionLinearInterpolant:T.LinearInterpolant;
     return [nodes[i][keys[p]],new Interp(t,v,v.length/t.length)];
   });
   const baked=[];
   function capture(o,p){
     const i=nodes.indexOf(o);
     const old=tracks.findIndex(a=>a[0]===i&&a[1]===p);
     if(old>=0)tracks.splice(old,1);
     const values=new Float32Array(times.length*(p==='rotation'?4:3));
     tracks.push([i,p,times,values]);baked.push([o[ keys[p] ],values]);
   }
   for(const {bone:o,root} of rig.joints){capture(o,'rotation');if(root)capture(o,'translation');}
   for(const key of ['HandL','ElbowL','ShoulderL'])capture(bone[key],'rotation');
   if(socket)for(const p of ['translation','rotation','scale'])capture(bone[socket],p);
   for(let f=0;f<times.length;f++){
     clock=times[f];armRest.clear();
     rest.forEach(([p,q,s],i)=>{nodes[i].position.copy(p);nodes[i].quaternion.copy(q);nodes[i].scale.copy(s);});
     for(const [o,s] of samples)o.fromArray(s.evaluate(clock));
     updateHands(f?1/30:1,hold);
     if(socket){
       const o=bone[socket];
       if(me.move==='Dance')o.scale.setScalar(.001);
       else if(leftFit[me.left]){
         o.position.add(held.left.position.clone().applyQuaternion(o.quaternion));
         o.quaternion.multiply(held.left.quaternion);
       }
     }
     for(const [o,v] of baked)o.toArray(v,f*(o.isQuaternion?4:3));
   }
 }
}
