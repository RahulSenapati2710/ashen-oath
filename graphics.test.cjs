// Deterministic checks for maps, material masks, pass scheduling and restoration.
const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const THREE = require("three");
const context = vm.createContext({
  THREE,
  assert,
  Float32Array,
  Uint8Array,
  console,
  actors: [0, 0, 0xff5c17, 0x7bdfff, 0xcf98ff].map((c) => [
    0,
    0,
    0,
    0,
    0,
    0,
    c,
  ]),
  settings: { quality: 1 },
  document: {
    createElement() {
      return {
        getContext() {
          return {
            fillRect() {},
            createRadialGradient() {
              return { addColorStop() {} };
            },
          };
        },
      };
    },
  },
});
for (let file of ["models", "rendering", "terrain", "software"])
  vm.runInContext(fs.readFileSync("dist/" + file + ".js", "utf8"), context);
vm.runInContext(
  `
const tile=RenderKit.tile();
assert.equal(tile.norm.length,256*256*4);
for(let i=0;i<tile.norm.length;i+=4){
 const len=Math.hypot(tile.norm[i]-128,tile.norm[i+1]-128,tile.norm[i+2]-128);
 assert(Math.abs(len-127)<2);
 assert(tile.surface[i+1]>=65);
}
assert(new Set(tile.surface.filter((_,i)=>i%4===1)).size>60);
for(let j=2;j<=4;j++){
 let d=dragon(j),thin=0,glow=0;
 d.traverse(o=>{
  if(!o.isMesh)return;
  let attr=o.geometry.attributes.response;
  assert.equal(attr.count,o.geometry.attributes.position.count);
  for(let k=0;k<attr.count;k++){thin+=attr.getY(k);glow+=attr.getZ(k)}
 });
 assert(thin>0&&glow>0);
}
for(let ch of [0,1]){
 const scene=new T.Scene(),env=terrain(scene,ch),cam=new T.PerspectiveCamera(54,1.6,.1,300);
 cam.position.set(0,4,19);cam.lookAt(0,1,0);
 const passes=[],renderer={extensions:{has:()=>true},shadowMap:{autoUpdate:true},
 getDrawingBufferSize:v=>v.set(960,600),setRenderTarget(t){this.target=t},
 render(o){passes.push(this.target)}};
 scene.add(man(0));env.update(1,.016,cam);
 const fx=new RenderKit.Pipeline({scene,env,ch,cam,renderer,time:1});
 assert.equal(!!fx.water,!ch);
 assert.equal(fx.frame.width,960);
 assert.equal(fx.ping.width,240);
 assert.equal(renderer.toneMapping,T.ACESFilmicToneMapping);
 assert(env.land.material.normalMap&&env.land.material.roughnessMap);
 fx.render();
 assert.equal(passes.length,ch?4:5);
 assert.equal(passes.at(-1),null);
 assert(env.land.visible&&scene.children.find(o=>o.grass).visible&&renderer.shadowMap.autoUpdate);
 if(!ch){
  assert.equal(passes[0],fx.mirror);
  assert.equal(fx.mirrorCam.position.y,2*RenderKit.level-cam.position.y);
  assert(fx.water.visible);
 }
 settings.quality=0;passes.length=0;fx.resize();fx.render();
 assert.equal(passes.length,1);assert(!renderer.shadowMap.enabled);
 settings.quality=1;settings.bloom=false;settings.reflections=false;
 passes.length=0;fx.resize();fx.render();assert.equal(passes.length,2);
 delete settings.bloom;delete settings.reflections;fx.dispose()
}
`,
  context,
);
console.log("Graphics checks passed for both chapters and presets.");
vm.runInContext(
  `
const canvas={getContext(){return {canvas:this,createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){},fillRect(){},createRadialGradient(){return {addColorStop(){}}}}}};
settings.bloom=false;
for(let ch of [0,1]){
 let scene=new T.Scene(),env=terrain(scene,ch),cam=new T.PerspectiveCamera(54,1.6,.1,300),m=man(0);
 m.position.z=13;scene.add(m);cam.position.set(0,4,19);cam.lookAt(0,1,0);
 const r=new SoftRenderer(canvas,ch);
 r.setPixelRatio(1);r.setSize(320,200);
 env.update(1,.01,cam);r.render(scene,cam,1);
 assert(new Set(r.buf).size>200);
 const before=r.buf.slice();settings.reflections=false;r.render(scene,cam,1);
 const changed=r.buf.reduce((sum,c,i)=>sum+(c!==before[i]),0);
 assert(ch?changed===0:changed>150);
 delete settings.reflections;
}
`,
  context,
);
console.log("CPU frames and reflection isolation passed.");
