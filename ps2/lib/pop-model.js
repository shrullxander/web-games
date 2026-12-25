/* POP! ARCADE — minimal local GLB (glTF 2.0 binary) loader for the global
   THREE build. Supports skinned meshes, embedded textures, PBR materials and
   TRS animation clips. No CDN, no modules. Models: CC0 (see CREDITS.md). */
(function(){
'use strict';
const cache={};
const COMP={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const NCOMP={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};

function accessorArray(gltf,bin,idx){
  const acc=gltf.accessors[idx],bv=gltf.bufferViews[acc.bufferView];
  const Type=COMP[acc.componentType],n=NCOMP[acc.type];
  const byteOff=(bv.byteOffset||0)+(acc.byteOffset||0);
  const stride=bv.byteStride;
  if(stride&&stride!==Type.BYTES_PER_ELEMENT*n){
    const out=new Type(acc.count*n);
    const src=new DataView(bin);
    for(let i=0;i<acc.count;i++)for(let c=0;c<n;c++){
      const o=byteOff+i*stride+c*Type.BYTES_PER_ELEMENT;
      out[i*n+c]=Type===Float32Array?src.getFloat32(o,true):
        Type===Uint32Array?src.getUint32(o,true):
        Type===Uint16Array?src.getUint16(o,true):
        Type===Int16Array?src.getInt16(o,true):
        Type===Int8Array?src.getInt8(o):src.getUint8(o);
    }
    return out;
  }
  return new Type(bin,byteOff,acc.count*n);
}
function normalized(arr,acc){
  if(!acc.normalized)return arr;
  const out=new Float32Array(arr.length);
  const max=arr instanceof Int8Array?127:arr instanceof Int16Array?32767:
    arr instanceof Uint8Array?255:65535;
  const signed=arr instanceof Int8Array||arr instanceof Int16Array;
  for(let i=0;i<arr.length;i++)out[i]=signed?Math.max(arr[i]/max,-1):arr[i]/max;
  return out;
}
function attr(gltf,bin,idx,itemSize){
  const acc=gltf.accessors[idx];
  let arr=accessorArray(gltf,bin,idx);
  arr=normalized(arr,acc);
  if(!(arr instanceof Float32Array)&&itemSize)arr=new Float32Array(arr);
  return new THREE.BufferAttribute(arr,itemSize||NCOMP[acc.type]);
}

function buildScene(gltf,bin){
  const textures=(gltf.textures||[]).map(t=>{
    const img=gltf.images[t.source];
    let tex;
    if(img.bufferView!==undefined){
      const bv=gltf.bufferViews[img.bufferView];
      const blob=new Blob([new Uint8Array(bin,bv.byteOffset||0,bv.byteLength)],
        {type:img.mimeType||'image/png'});
      tex=new THREE.TextureLoader().load(URL.createObjectURL(blob));
    }else tex=new THREE.TextureLoader().load(img.uri);
    tex.colorSpace=THREE.SRGBColorSpace;
    tex.flipY=false;
    const s=(gltf.samplers||[])[t.sampler];
    if(s){
      tex.wrapS=s.wrapS===33071?THREE.ClampToEdgeWrapping:s.wrapS===33648?THREE.MirroredRepeatWrapping:THREE.RepeatWrapping;
      tex.wrapT=s.wrapT===33071?THREE.ClampToEdgeWrapping:s.wrapT===33648?THREE.MirroredRepeatWrapping:THREE.RepeatWrapping;
    }
    return tex;
  });
  const materials=(gltf.materials||[]).map(m=>{
    const p=m.pbrMetallicRoughness||{};
    const mat=new THREE.MeshStandardMaterial({
      name:m.name||'',
      color:new THREE.Color(1,1,1),
      roughness:Math.min(p.roughnessFactor!==undefined?p.roughnessFactor:1,.85),
      metalness:Math.min(p.metallicFactor!==undefined?p.metallicFactor:0,.25),
      side:m.doubleSided?THREE.DoubleSide:THREE.FrontSide
    });
    if(p.baseColorFactor)mat.color.setRGB(p.baseColorFactor[0],p.baseColorFactor[1],p.baseColorFactor[2],THREE.SRGBColorSpace);
    if(p.baseColorFactor&&p.baseColorFactor[3]<1){mat.transparent=true;mat.opacity=p.baseColorFactor[3];}
    if(p.baseColorTexture)mat.map=textures[p.baseColorTexture.index];
    if(m.emissiveFactor)mat.emissive.setRGB(m.emissiveFactor[0],m.emissiveFactor[1],m.emissiveFactor[2],THREE.SRGBColorSpace);
    /* lift: games have no env map, raw PBR reads near-black */
    mat.emissive.add(mat.color.clone().multiplyScalar(.28));
    if(m.alphaMode==='MASK'){mat.alphaTest=m.alphaCutoff!==undefined?m.alphaCutoff:.5;}
    if(m.alphaMode==='BLEND')mat.transparent=true;
    return mat;
  });
  const defaultMat=new THREE.MeshStandardMaterial({color:0xcccccc,roughness:.85});

  const nodes=(gltf.nodes||[]).map(n=>{
    const o=n.isBoneHint?new THREE.Bone():new THREE.Object3D();
    o.name=(n.name||'').replace(/[.\[\]:\/]/g,'_');
    if(n.matrix){const m=new THREE.Matrix4().fromArray(n.matrix);m.decompose(o.position,o.quaternion,o.scale);}
    else{
      if(n.translation)o.position.fromArray(n.translation);
      if(n.rotation)o.quaternion.fromArray(n.rotation);
      if(n.scale)o.scale.fromArray(n.scale);
    }
    return o;
  });
  /* bones must be THREE.Bone for Skeleton; rebuild joint nodes as Bone */
  const jointSet=new Set();
  (gltf.skins||[]).forEach(s=>s.joints.forEach(j=>jointSet.add(j)));
  jointSet.forEach(j=>{
    const old=nodes[j],bone=new THREE.Bone();
    bone.name=old.name;bone.position.copy(old.position);
    bone.quaternion.copy(old.quaternion);bone.scale.copy(old.scale);
    nodes[j]=bone;
  });
  (gltf.nodes||[]).forEach((n,i)=>{
    (n.children||[]).forEach(c=>nodes[i].add(nodes[c]));
  });

  (gltf.nodes||[]).forEach((n,i)=>{
    if(n.mesh===undefined)return;
    const meshDef=gltf.meshes[n.mesh];
    meshDef.primitives.forEach(prim=>{
      const geo=new THREE.BufferGeometry();
      const A=prim.attributes;
      geo.setAttribute('position',attr(gltf,bin,A.POSITION,3));
      if(A.NORMAL!==undefined)geo.setAttribute('normal',attr(gltf,bin,A.NORMAL,3));
      else geo.computeVertexNormals();
      if(A.TEXCOORD_0!==undefined)geo.setAttribute('uv',attr(gltf,bin,A.TEXCOORD_0,2));
      if(A.COLOR_0!==undefined)geo.setAttribute('color',attr(gltf,bin,A.COLOR_0,
        NCOMP[gltf.accessors[A.COLOR_0].type]));
      if(prim.indices!==undefined){
        const ia=accessorArray(gltf,bin,prim.indices);
        geo.setIndex(new THREE.BufferAttribute(
          ia instanceof Uint32Array||ia instanceof Uint16Array?ia:new Uint32Array(ia),1));
      }
      const mat=prim.material!==undefined?materials[prim.material].clone():defaultMat.clone();
      if(A.COLOR_0!==undefined)mat.vertexColors=true;
      let mesh;
      if(n.skin!==undefined&&A.JOINTS_0!==undefined){
        geo.setAttribute('skinIndex',new THREE.BufferAttribute(
          new Uint16Array(accessorArray(gltf,bin,A.JOINTS_0)),4));
        geo.setAttribute('skinWeight',attr(gltf,bin,A.WEIGHTS_0,4));
        mesh=new THREE.SkinnedMesh(geo,mat);
        const skin=gltf.skins[n.skin];
        const bones=skin.joints.map(j=>nodes[j]);
        let inverses=null;
        if(skin.inverseBindMatrices!==undefined){
          const arr=accessorArray(gltf,bin,skin.inverseBindMatrices);
          inverses=[];
          for(let k=0;k<bones.length;k++)
            inverses.push(new THREE.Matrix4().fromArray(arr,k*16));
        }
        mesh.userData._skeleton=new THREE.Skeleton(bones,inverses);
        mesh.frustumCulled=false;
      }else mesh=new THREE.Mesh(geo,mat);
      mesh.castShadow=true;mesh.receiveShadow=true;
      nodes[i].add(mesh);
    });
  });

  const root=new THREE.Group();
  const scene=gltf.scenes[gltf.scene||0];
  scene.nodes.forEach(n=>root.add(nodes[n]));
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(o.isSkinnedMesh&&o.userData._skeleton)
      o.bind(o.userData._skeleton,new THREE.Matrix4());
  });

  const clips=(gltf.animations||[]).map(a=>{
    const tracks=[];
    a.channels.forEach(ch=>{
      const s=a.samplers[ch.sampler];
      const times=accessorArray(gltf,bin,s.input);
      const values=accessorArray(gltf,bin,s.output);
      const node=nodes[ch.target.node];
      if(!node||!node.name)return;
      const interp=s.interpolation==='STEP'?THREE.InterpolateDiscrete:
        s.interpolation==='CUBICSPLINE'?THREE.InterpolateSmooth:THREE.InterpolateLinear;
      let track;
      if(ch.target.path==='rotation')
        track=new THREE.QuaternionKeyframeTrack(node.name+'.quaternion',times,values,interp);
      else if(ch.target.path==='translation')
        track=new THREE.VectorKeyframeTrack(node.name+'.position',times,values,interp);
      else if(ch.target.path==='scale')
        track=new THREE.VectorKeyframeTrack(node.name+'.scale',times,values,interp);
      if(track)tracks.push(track);
    });
    const name=(a.name||'anim').split('|').pop();
    return new THREE.AnimationClip(name,-1,tracks);
  });
  return {root,clips,nodes};
}

function cloneTemplate(tpl){
  const root=tpl.root.clone(true);
  /* rebind skinned meshes to cloned bones (matched by traversal order) */
  const srcBones=[],dstBones=[];
  tpl.root.traverse(o=>{if(o.isBone)srcBones.push(o);});
  root.traverse(o=>{if(o.isBone)dstBones.push(o);});
  const bySrc=new Map(srcBones.map((b,i)=>[b,dstBones[i]]));
  const srcMeshes=[],dstMeshes=[];
  tpl.root.traverse(o=>{if(o.isSkinnedMesh)srcMeshes.push(o);});
  root.traverse(o=>{if(o.isSkinnedMesh)dstMeshes.push(o);});
  root.updateMatrixWorld(true);
  dstMeshes.forEach((m,i)=>{
    const src=srcMeshes[i];
    const bones=src.skeleton.bones.map(b=>bySrc.get(b));
    m.bind(new THREE.Skeleton(bones,src.skeleton.boneInverses.map(x=>x.clone())),
      new THREE.Matrix4());
    m.frustumCulled=false;
  });
  return root;
}

function makeInstance(tpl){
  const root=cloneTemplate(tpl);
  const mixer=new THREE.AnimationMixer(root);
  const actions={};
  tpl.clips.forEach(c=>{actions[c.name]=mixer.clipAction(c);});
  let current=null;
  const inst={
    root,mixer,actions,
    names:Object.keys(actions),
    play(name,opts){
      opts=opts||{};
      const a=actions[name]||actions[Object.keys(actions).find(k=>
        k.toLowerCase()===String(name).toLowerCase())];
      if(!a)return null;
      if(current===a&&a.isRunning()&&!opts.restart)return a;
      a.reset();
      a.setLoop(opts.once?THREE.LoopOnce:THREE.LoopRepeat,opts.once?1:Infinity);
      a.clampWhenFinished=!!opts.once;
      a.timeScale=opts.speed||1;
      a.enabled=true;
      if(current&&current!==a){a.crossFadeFrom(current,opts.fade!==undefined?opts.fade:.18,false);}
      a.play();
      current=a;
      return a;
    },
    stop(){mixer.stopAllAction();current=null;},
    update(dt){mixer.update(dt);},
    bone(name){let f=null;root.traverse(o=>{if(!f&&o.name===name)f=o;});return f;},
    fitHeight(h){
      const measure=()=>{
        root.updateMatrixWorld(true);
        const box=new THREE.Box3();const v=new THREE.Vector3(),tv=new THREE.Vector3();
        let any=false;
        root.traverse(o=>{
          if(o.isSkinnedMesh){
            o.skeleton.update();
            const pos=o.geometry.attributes.position;
            const si=o.geometry.attributes.skinIndex;
            const sw=o.geometry.attributes.skinWeight;
            const bm=o.skeleton.boneMatrices;
            const step=Math.max(1,Math.floor(pos.count/3000));
            for(let i=0;i<pos.count;i+=step){
              v.fromBufferAttribute(pos,i);
              tv.set(0,0,0);
              for(let k=0;k<4;k++){
                const w=sw.getComponent(i,k);if(!w)continue;
                const m=new THREE.Matrix4().fromArray(bm,si.getComponent(i,k)*16);
                tv.addScaledVector(v.clone().applyMatrix4(m),w);
              }
              box.expandByPoint(tv);any=true;
            }
          }
        });
        if(!any)box.setFromObject(root);
        return box;
      };
      let box=measure();
      const height=Math.max(.01,box.max.y-box.min.y);
      root.scale.multiplyScalar(h/height);
      box=measure();
      root.position.y-=box.min.y;
      return root;
    },
    /* Dress-up: recolor by glTF material name. map = {Shirt:0xff0000,
       'Hair*':[0x222222,.8]} — value hex = set, [hex,amt] = lerp amt.
       '*' suffix = prefix match. Emissive lift follows the new color. */
    recolor(map){
      root.traverse(o=>{
        if(!o.isMesh||!o.material||!o.material.color)return;
        const name=o.material.name||'';
        for(const key in map){
          const hit=key.endsWith('*')?name.startsWith(key.slice(0,-1)):name===key;
          if(!hit)continue;
          const v=map[key];
          o.material=o.material.clone();
          if(Array.isArray(v))o.material.color.lerp(new THREE.Color(v[0]),v[1]);
          else o.material.color.setHex(v);
          if(o.material.emissive)
            o.material.emissive.copy(o.material.color).multiplyScalar(.30);
          break;
        }
      });
    },
    /* Dress-up: attach accessory groups to rig bones so they follow the
       animation. items = [{bone:'Head'|'Chest'|'Torso'|'Hips'|'Wrist_R'|
       'Palm_R'|'Shoulder_L'|..., at:[x,y,z], rot:[rx,ry,rz], make:()=>Group}]
       or arrays of such (presets in PopModel.outfit return ready items).
       Offsets/rotations are in character space (+Z forward, +Y up, meters
       for a 1.8 m character; pass fitted height to scale). Call inside
       attach()'s onReady, while the idle pose is near-neutral. */
    wear(items,height){
      const flat=[];
      (items||[]).forEach(it=>{if(Array.isArray(it))flat.push(...it);
        else if(it)flat.push(it);});
      if(!flat.length)return;
      root.updateMatrixWorld(true);
      const rootQ=new THREE.Quaternion();
      root.getWorldQuaternion(rootQ);
      const s=(height||1.8)/1.8;
      flat.forEach(it=>{
        const names=[it.bone].concat(it.boneAlt||[]);
        let bone=null;
        for(const n of names){bone=inst.bone(n);if(bone)break;}
        if(!bone||!it.make)return;
        const acc=it.make();
        if(!acc)return;
        acc.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
        const bp=new THREE.Vector3();
        bone.getWorldPosition(bp);
        const off=new THREE.Vector3(...(it.at||[0,0,0]))
          .multiplyScalar(s).applyQuaternion(rootQ);
        acc.position.copy(bp).add(off);
        const q=new THREE.Quaternion().setFromEuler(
          new THREE.Euler(...(it.rot||[0,0,0])));
        acc.quaternion.copy(rootQ).multiply(q);
        acc.scale.setScalar(s);
        /* parent to scene root first so attach() can bake the world pose
           into bone-local space; accessory then rides the bone. */
        let top=root;while(top.parent)top=top.parent;
        top.add(acc);acc.updateMatrixWorld(true);
        bone.attach(acc);
      });
    },
    tint(hex,amount){
      const c=new THREE.Color(hex);
      root.traverse(o=>{
        if(o.isMesh&&o.material&&o.material.color){
          o.material=o.material.clone();
          o.material.color.lerp(c,amount===undefined?.35:amount);
          if(o.material.emissive)o.material.emissive.copy(o.material.color).multiplyScalar(.28);
        }
      });
    }
  };
  return inst;
}

function parseGLB(buf){
  const dv=new DataView(buf);
  if(dv.getUint32(0,true)!==0x46546C67)throw new Error('not GLB');
  let off=12,json=null,bin=null;
  while(off<buf.byteLength){
    const len=dv.getUint32(off,true),type=dv.getUint32(off+4,true);
    if(type===0x4E4F534A)json=JSON.parse(new TextDecoder().decode(
      new Uint8Array(buf,off+8,len)));
    else if(type===0x004E4942)bin=buf.slice(off+8,off+8+len);
    off+=8+len;
  }
  return buildScene(json,bin);
}

/* ---- outfit presets: ready wear() items, authored in meters for a
   1.8 m character facing +Z. Each returns item(s) with bone/at/rot/make. */
function oMat(hex,rough,metal,emissive){
  const m=new THREE.MeshStandardMaterial({color:hex,
    roughness:rough===undefined?.75:rough,
    metalness:metal===undefined?.05:metal});
  m.emissive=new THREE.Color(hex).multiplyScalar(emissive===undefined?.30:emissive);
  return m;
}
function oMesh(geo,mat,x,y,z,rx,ry,rz,sx,sy,sz){
  const m=new THREE.Mesh(geo,mat);
  m.position.set(x||0,y||0,z||0);
  m.rotation.set(rx||0,ry||0,rz||0);
  if(sx!==undefined)m.scale.set(sx,sy===undefined?sx:sy,sz===undefined?sx:sz);
  return m;
}
function oGroup(parts){const g=new THREE.Group();parts.forEach(p=>g.add(p));return g;}
const outfit={
  hood(c,trim){return{bone:'Head',at:[0,.10,-.035],make:()=>oGroup([
    oMesh(new THREE.SphereGeometry(.165,18,14,0,Math.PI*2,0,Math.PI*.72),
      oMat(c,.9),0,.015,-.02,-.5,0,0,1,1.08,1.05),
    oMesh(new THREE.TorusGeometry(.145,.028,10,22),oMat(trim||c,.85),
      0,.02,.045,.35,0,0,1,1.15,1),
    oMesh(new THREE.ConeGeometry(.09,.22,12),oMat(c,.9),0,-.05,-.17,2.6,0,0)
  ])};},
  cap(c,brim){return{bone:'Head',at:[0,.155,0],make:()=>oGroup([
    oMesh(new THREE.SphereGeometry(.145,18,12,0,Math.PI*2,0,Math.PI*.52),
      oMat(c,.85),0,0,-.01,-.12,0,0,1,.85,1),
    oMesh(new THREE.BoxGeometry(.17,.02,.15),oMat(brim||c,.85),0,-.015,.16,-.1,0,0),
    oMesh(new THREE.SphereGeometry(.035,10,8),oMat(brim||c,.85),0,.105,-.01)
  ])};},
  helmet(c,visor){return{bone:'Head',at:[0,.09,0],make:()=>oGroup([
    oMesh(new THREE.SphereGeometry(.16,18,14,0,Math.PI*2,0,Math.PI*.68),
      oMat(c,.35,.55),0,.01,-.01,-.15,0,0,1,1.02,1.05),
    oMesh(new THREE.BoxGeometry(.24,.07,.03),oMat(visor||0x101820,.15,.7,.12),
      0,.015,.135,-.1,0,0),
    oMesh(new THREE.BoxGeometry(.05,.05,.26),oMat(c,.35,.55),0,.145,-.01)
  ])};},
  headband(c){return{bone:'Head',at:[0,.175,-.01],make:()=>oGroup([
    oMesh(new THREE.TorusGeometry(.135,.032,10,22),oMat(c,.9),0,0,0,Math.PI/2-.18,0,0,1,1,.92),
    oMesh(new THREE.BoxGeometry(.07,.16,.015),oMat(c,.9),.1,-.1,-.11,.25,0,.35),
    oMesh(new THREE.BoxGeometry(.07,.13,.015),oMat(c,.9),.15,-.08,-.09,.2,0,.6)
  ])};},
  mask(c){return{bone:'Head',at:[0,-.045,.085],make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.17,.11,.07),oMat(c,.9),0,0,.02,.15,0,0)
  ])};},
  goggles(c,lens){return{bone:'Head',at:[0,.125,.1],make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.23,.075,.05),oMat(c,.6,.2),0,0,.03),
    oMesh(new THREE.BoxGeometry(.2,.05,.015),oMat(lens||0x66d9ff,.1,.6,.55),0,0,.06),
    oMesh(new THREE.TorusGeometry(.135,.018,8,20),oMat(c,.9),0,-.01,-.09,Math.PI/2-.1,0,0)
  ])};},
  crown(c,gem){return{bone:'Head',at:[0,.19,0],make:()=>{const p=[
    oMesh(new THREE.CylinderGeometry(.13,.14,.09,14,1,true),
      oMat(c,.3,.8),0,0,0)];
    for(let i=0;i<6;i++){const a=i/6*Math.PI*2;
      p.push(oMesh(new THREE.ConeGeometry(.032,.11,6),oMat(c,.3,.8),
        Math.sin(a)*.125,.09,Math.cos(a)*.125));}
    p.push(oMesh(new THREE.OctahedronGeometry(.035),
      oMat(gem||0xff3355,.2,.3,.7),0,0,.14));
    return oGroup(p);}};},
  horns(c){return{bone:'Head',at:[0,.13,0],make:()=>oGroup([
    oMesh(new THREE.ConeGeometry(.045,.24,10),oMat(c,.55),-.13,.08,-.02,0,0,.75),
    oMesh(new THREE.ConeGeometry(.045,.24,10),oMat(c,.55),.13,.08,-.02,0,0,-.75)
  ])};},
  mohawk(c){return{bone:'Head',at:[0,.17,-.01],make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.035,.17,.3),oMat(c,.9),0,.05,0,-.08,0,0)
  ])};},
  backpack(c,accent){return{bone:'Chest',boneAlt:['Torso'],at:[0,-.02,-.25],
    make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.36,.46,.2),oMat(c,.9),0,0,0),
    oMesh(new THREE.SphereGeometry(.18,14,10),oMat(c,.9),0,.23,0,0,0,0,1,.55,.58),
    oMesh(new THREE.BoxGeometry(.26,.24,.07),oMat(accent||c,.85),0,-.06,-.13),
    oMesh(new THREE.BoxGeometry(.3,.06,.03),oMat(accent||c,.85),0,.16,-.115),
    oMesh(new THREE.BoxGeometry(.07,.4,.03),oMat(accent||c,.85),-.14,0,.21),
    oMesh(new THREE.BoxGeometry(.07,.4,.03),oMat(accent||c,.85),.14,0,.21)
  ])};},
  vest(c,trim){return{bone:'Chest',boneAlt:['Torso'],at:[0,-.03,0],
    make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.4,.42,.07),oMat(c,.85),0,0,.155),
    oMesh(new THREE.BoxGeometry(.4,.42,.07),oMat(c,.85),0,0,-.155),
    oMesh(new THREE.BoxGeometry(.07,.42,.3),oMat(c,.85),-.2,0,0),
    oMesh(new THREE.BoxGeometry(.07,.42,.3),oMat(c,.85),.2,0,0),
    oMesh(new THREE.BoxGeometry(.34,.035,.02),oMat(trim||c,.7),0,.15,.195),
    oMesh(new THREE.BoxGeometry(.34,.035,.02),oMat(trim||c,.7),0,-.16,.195),
    oMesh(new THREE.BoxGeometry(.1,.13,.03),oMat(trim||c,.7),-.1,-.02,.2),
    oMesh(new THREE.BoxGeometry(.1,.13,.03),oMat(trim||c,.7),.1,-.02,.2)
  ])};},
  chestplate(c,trim,emblem){return{bone:'Chest',boneAlt:['Torso'],at:[0,-.02,0],
    make:()=>oGroup([
    oMesh(new THREE.CylinderGeometry(.27,.24,.44,14,1,true,-.85,1.7),
      oMat(c,.32,.75),0,0,0,0,Math.PI,0,1,1,.78),
    oMesh(new THREE.TorusGeometry(.155,.02,8,20),oMat(trim||c,.3,.8),
      0,.205,0,Math.PI/2,0,0,1,.78,1),
    oMesh(new THREE.OctahedronGeometry(.06),oMat(emblem||trim||c,.25,.5,.6),
      0,.04,.215,0,0,0,1,1.35,.45)
  ])};},
  badge(c){return{bone:'Chest',boneAlt:['Torso'],at:[-.13,.1,.2],
    make:()=>oGroup([
    oMesh(new THREE.CylinderGeometry(.045,.045,.018,6),oMat(c,.25,.85),
      0,0,0,Math.PI/2,0,0),
    oMesh(new THREE.SphereGeometry(.02,10,8),oMat(c,.25,.85),0,0,.015)
  ])};},
  scarf(c){return{bone:'Neck',boneAlt:['Chest','Torso'],at:[0,.02,0],
    make:()=>oGroup([
    oMesh(new THREE.TorusGeometry(.1,.034,10,20),oMat(c,.95),0,0,0,Math.PI/2-.15,0,0),
    oMesh(new THREE.BoxGeometry(.11,.34,.03),oMat(c,.95),.09,-.2,-.13,.18,0,.12),
    oMesh(new THREE.BoxGeometry(.11,.05,.035),oMat(c,.95),.11,-.36,-.16,.18,0,.12)
  ])};},
  cape(c,trim){return{bone:'Chest',boneAlt:['Torso'],at:[0,.16,-.19],
    rot:[.14,0,0],make:()=>{
    const geo=new THREE.PlaneGeometry(.52,.95,6,8);
    const pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i),t=(.475-y)/.95;
      pos.setX(i,pos.getX(i)*(0.72+0.55*t));
      pos.setZ(i,-Math.sin(t*Math.PI)*.09-t*.1);
    }
    geo.computeVertexNormals();
    const mat=oMat(c,.92);mat.side=THREE.DoubleSide;
    const cape=oMesh(geo,mat,0,-.47,0);
    return oGroup([cape,
      oMesh(new THREE.SphereGeometry(.045,10,8),oMat(trim||c,.3,.8),-.17,0,.1),
      oMesh(new THREE.SphereGeometry(.045,10,8),oMat(trim||c,.3,.8),.17,0,.1),
      oMesh(new THREE.BoxGeometry(.36,.035,.02),oMat(trim||c,.5,.5),0,-.01,.11)
    ]);}};},
  wings(c,accent){return{bone:'Chest',boneAlt:['Torso'],at:[0,.08,-.2],
    make:()=>{const p=[];[-1,1].forEach(s=>{
      for(let i=0;i<4;i++)
        p.push(oMesh(new THREE.ConeGeometry(.09-i*.012,.62-i*.07,8),
          oMat(i%2?accent||c:c,.8),s*(.16+i*.13),.16-i*.1,-.05-i*.02,
          .5,0,s*(1.05-i*.22),1,1,.32));
    });return oGroup(p);}};},
  pauldrons(c,trim){return['Shoulder_L','Shoulder_R'].map((b,i)=>({
    bone:b,at:[i? .055:-.055,.06,0],make:()=>oGroup([
    oMesh(new THREE.SphereGeometry(.135,14,10,0,Math.PI*2,0,Math.PI*.62),
      oMat(c,.32,.75),0,0,0,0,0,(i?-1:1)*.25,1.15,.9,1.15),
    oMesh(new THREE.TorusGeometry(.1,.02,8,18),oMat(trim||c,.3,.8),
      0,-.045,0,Math.PI/2,0,0)
  ])}));},
  gloves(c){return[['Wrist_L','Palm_L'],['Wrist_R','Palm_R']].map(pair=>({
    bone:pair[0],boneAlt:[pair[1]],at:[0,-.03,0],make:()=>oGroup([
    oMesh(new THREE.SphereGeometry(.075,12,10),oMat(c,.8),0,0,0,0,0,0,1,1.25,1.1),
    oMesh(new THREE.CylinderGeometry(.062,.07,.09,12),oMat(c,.8),0,.09,0)
  ])}));},
  belt(c,buckle){return{bone:'Hips',at:[0,.06,0],make:()=>oGroup([
    oMesh(new THREE.TorusGeometry(.185,.042,10,22),oMat(c,.8),0,0,0,
      Math.PI/2,0,0,1,.82,1),
    oMesh(new THREE.BoxGeometry(.11,.09,.03),oMat(buckle||c,.3,.8),0,0,.185),
    oMesh(new THREE.BoxGeometry(.09,.16,.04),oMat(c,.85),.19,-.1,.05,0,0,.1)
  ])};},
  tassets(c,trim){return{bone:'Hips',at:[0,.02,0],make:()=>oGroup([
    oMesh(new THREE.CylinderGeometry(.21,.27,.24,14,1,true),
      oMat(c,.4,.6),0,-.1,0,0,0,0,1,1,.85),
    oMesh(new THREE.TorusGeometry(.215,.022,8,20),oMat(trim||c,.3,.8),
      0,.015,0,Math.PI/2,0,0,1,.85,1)
  ])};},
  shield(c,trim,emblem){return{bone:'Wrist_L',boneAlt:['Palm_L'],
    at:[-.06,-.05,.1],rot:[0,-.25,0],make:()=>oGroup([
    oMesh(new THREE.CylinderGeometry(.3,.3,.04,24),
      oMat(c,.35,.7),0,0,0,Math.PI/2,0,0),
    oMesh(new THREE.TorusGeometry(.3,.028,8,24),oMat(trim||c,.3,.85),0,0,.01),
    oMesh(new THREE.SphereGeometry(.085,14,10),oMat(trim||c,.3,.85),
      0,0,.05,0,0,0,1,1,.55),
    oMesh(new THREE.OctahedronGeometry(.07),oMat(emblem||trim||c,.25,.5,.6),
      0,.16,.045,0,0,0,1,1.3,.4),
    oMesh(new THREE.BoxGeometry(.05,.3,.03),oMat(0x4a3520,.9),0,0,-.05)
  ])};},
  sword(blade,grip,guard){return{bone:'Wrist_R',boneAlt:['Palm_R'],
    at:[0,-.05,.02],rot:[Math.PI/2.25,0,0],make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.055,.62,.014),oMat(blade||0xd8e6f5,.18,.9),0,.42,0),
    oMesh(new THREE.ConeGeometry(.04,.14,4),oMat(blade||0xd8e6f5,.18,.9),
      0,.79,0,0,Math.PI/4,0,1,1,.3),
    oMesh(new THREE.BoxGeometry(.2,.035,.045),oMat(guard||0xd8a83a,.3,.85),0,.1,0),
    oMesh(new THREE.CylinderGeometry(.026,.03,.17,10),oMat(grip||0x4a2c18,.9),0,0,0),
    oMesh(new THREE.SphereGeometry(.04,10,8),oMat(guard||0xd8a83a,.3,.85),0,-.1,0)
  ])};},
  dagger(blade,grip){return{bone:'Wrist_L',boneAlt:['Palm_L'],
    at:[0,-.05,.02],rot:[Math.PI/2.25,0,0],make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.04,.3,.012),oMat(blade||0xd8e6f5,.18,.9),0,.24,0),
    oMesh(new THREE.ConeGeometry(.03,.09,4),oMat(blade||0xd8e6f5,.18,.9),
      0,.43,0,0,Math.PI/4,0,1,1,.3),
    oMesh(new THREE.BoxGeometry(.12,.03,.04),oMat(0x8a8f99,.35,.8),0,.08,0),
    oMesh(new THREE.CylinderGeometry(.022,.026,.13,10),oMat(grip||0x2c2c34,.9),0,0,0)
  ])};},
  hammer(head,handle){return{bone:'Wrist_R',boneAlt:['Palm_R'],
    at:[0,-.05,.02],rot:[Math.PI/2.4,0,0],make:()=>oGroup([
    oMesh(new THREE.CylinderGeometry(.03,.035,.62,10),oMat(handle||0x6b4423,.9),0,.22,0),
    oMesh(new THREE.BoxGeometry(.34,.17,.17),oMat(head,.35,.75),0,.56,0),
    oMesh(new THREE.BoxGeometry(.06,.2,.2),oMat(head,.35,.75),-.19,.56,0),
    oMesh(new THREE.BoxGeometry(.06,.2,.2),oMat(head,.35,.75),.19,.56,0)
  ])};},
  staff(c,orb){return{bone:'Wrist_R',boneAlt:['Palm_R'],
    at:[0,-.05,.02],rot:[Math.PI/2.15,0,0],make:()=>oGroup([
    oMesh(new THREE.CylinderGeometry(.025,.032,.95,10),oMat(c,.85),0,.3,0),
    oMesh(new THREE.OctahedronGeometry(.09),oMat(orb,.2,.3,.85),0,.86,0),
    oMesh(new THREE.TorusGeometry(.11,.018,8,18),oMat(0xd8a83a,.3,.85),0,.86,0,.6,0,0)
  ])};},
  boots(c){return[['Foot_L'],['Foot_R']].map(pair=>({
    bone:pair[0],at:[0,.015,.03],make:()=>oGroup([
    oMesh(new THREE.BoxGeometry(.11,.09,.26),oMat(c,.75),0,0,.03),
    oMesh(new THREE.CylinderGeometry(.065,.075,.16,12),oMat(c,.75),0,.09,-.03)
  ])}));},
  antenna(c,tip){return{bone:'Head',at:[0,.2,0],make:()=>oGroup([
    oMesh(new THREE.CylinderGeometry(.012,.012,.3,8),oMat(c,.4,.7),0,.13,0,0,0,.18),
    oMesh(new THREE.SphereGeometry(.04,12,10),oMat(tip||c,.25,.3,.9),-.055,.29,0)
  ])};},
  collar(c,gem){return{bone:'Neck',boneAlt:['Chest','Torso'],at:[0,0,0],
    make:()=>oGroup([
    oMesh(new THREE.TorusGeometry(.105,.028,10,20),oMat(c,.35,.7),0,0,0,Math.PI/2-.12,0,0),
    oMesh(new THREE.OctahedronGeometry(.045),oMat(gem||0x66d9ff,.2,.3,.8),0,-.07,.11)
  ])};}
};

window.PopModel={
  outfit,
  load(url){
    if(!cache[url]){
      const key=String(url).split('/').pop().replace(/\.glb$/,'');
      const data=(window.PopModelData||{})[key];
      if(data){
        cache[url]=(async()=>{
          const bin=atob(data);const bytes=new Uint8Array(bin.length);
          for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
          const stream=new Blob([bytes]).stream()
            .pipeThrough(new DecompressionStream('gzip'));
          return parseGLB(await new Response(stream).arrayBuffer());
        })();
      }else cache[url]=fetch(url).then(r=>{
        if(!r.ok)throw new Error('model '+r.status+' '+url);
        return r.arrayBuffer();
      }).then(parseGLB);
    }
    return cache[url].then(tpl=>makeInstance(tpl));
  },
  /* Attach a GLB character into an existing rig group: hides the procedural
     meshes (kept as fallback if the model fails), fits height, returns a
     controller whose play() is safe to call before load finishes. */
  attach(rigGroup,url,height,onReady){
    const ctl={ready:false,inst:null,pending:null,
      play(name,opts){this.pending=[name,opts];
        if(this.inst)return this.inst.play(name,opts);},
      update(dt){if(this.inst)this.inst.update(dt);}};
    this.load(url).then(inst=>{
      const idle=inst.names.find(k=>/idle/i.test(k));
      if(idle)inst.play(idle);
      inst.update(0.001);
      inst.fitHeight(height);
      const holder=new THREE.Group();
      holder.add(inst.root);
      rigGroup.add(holder);
      rigGroup.traverse(o=>{
        if(o.isMesh&&!holder.children.includes(o)&&
           !isDescendant(o,holder))o.visible=false;
      });
      ctl.inst=inst;ctl.ready=true;ctl.holder=holder;
      if(ctl.pending)inst.play(ctl.pending[0],ctl.pending[1]);
      if(onReady)onReady(inst,holder);
    }).catch(err=>{
      console.warn('PopModel fallback (procedural kept):',url,err&&err.message);
    });
    function isDescendant(o,anc){let p=o.parent;while(p){if(p===anc)return true;p=p.parent;}return false;}
    return ctl;
  }
};
})();
