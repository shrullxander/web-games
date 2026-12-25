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

window.PopModel={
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
