let fs = require("fs"),
  vm = require("vm"),
  T = require("three");
let context = {
  THREE: T,
  console,
  settings: { easy: false },
  actors: [235, 145, 190, 210, 165].map((hp, i) => [
    "name",
    "",
    "",
    "spell",
    "",
    hp,
    0xfa5214,
  ]),
  chapters: [
    ["", "ford"],
    ["", "keep"],
  ],
  sound: () => {},
  $: () => ({ children: [], style: {} }),
  finish(win, n) {
    context.result = win;
  },
};
vm.createContext(context);
vm.runInContext(
  "let seed=27482; Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)",
  context,
);
for (let name of ["models", "rendering", "terrain", "flight", "fire", "battle"])
  vm.runInContext(fs.readFileSync("dist/" + name + ".js", "utf8"), context);
vm.runInContext(
  `
function test(ch,i,play){
 let b=Object.create(Battle.prototype);
 Object.assign(b,{scene:new T.Scene(),ch,boon:0,wave:0,score:0,gate:600,door:{x:0,z:30,hp:1},time:0,volley:7,notice:0,yaw:0,dash:0,evade:0,shake:0,rest:0,units:[],effects:[],keys:{Space:play,KeyF:play},stick:[0,0],light:new T.PointLight(),bits:[],team:actors.map((a,j)=>({hp:a[5],max:a[5],spell:0,model:j<2?man(j):dragon(j)})),p:{x:0,z:13,atk:0,hit:0,hp:1,cd:0}});
 b.change(i);b.spawn();let t=0;
 for(;t<4800&&typeof result!=='boolean';t++){
 let v=closest(b.p,b.units.filter(u=>!u.ally));
 if(ch && play){
   const intruder=closest(b.door,b.units.filter(u=>!u.ally&&u.assault));
   if(intruder&&dist(b.door,intruder)<13)v=intruder;
 }
 if(play&&v){let d=dist(b.p,v);if(b.flight){
 let err=Math.atan2(b.p.x-v.x,b.p.z-v.z)-b.flight.yaw;
 let turn=Math.atan2(Math.sin(err),Math.cos(err));
 b.stick=[-clamp(turn*2,-1,1),Math.abs(turn)<.8&&d>ranges[b.index]*.65?-1:1];
 }else b.stick=d>ranges[b.index]*.65?[(v.x-b.p.x)/d,(v.z-b.p.z)/d]:[0,0]}
 b.update(.05);
 }
 console.log('Chapter',ch+1,'fighter',i,'active',play,'seconds',Math.round(t*.05),'defeated',b.score,'gate',Math.round(b.gate),'win',result);
 if(result!==play || play&&b.score!==(ch?38:32) || !play&&ch&&b.gate>0)throw Error('Unexpected result');
}`,
  context,
);
for (let ch of [0, 1])
  for (let i of [0, 1, 2, 3, 4, 5]) {
    context.result = null;
    vm.runInContext(
      "test(" + ch + "," + (i % 5) + "," + (i != 5) + ")",
      context,
    );
  }
