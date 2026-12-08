import { BoxGeometry, CatmullRomCurve3, Group, Mesh, MeshStandardMaterial, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { contactType,jacket } from './harness-data';

const v=(x,y,z)=>new Vector3(x,y,z);
const auxiliary={servoBus:[.012,.013,.028],cutoff:[0,.012,.043],star:[-.045,.014,.027],logicGround:[-.034,.014,.027],ledCap:[.048,.014,.025]};
const componentMap={mcu:['board_esp32s3',0],pca:['board_pca9685',0],u1:['board_pca9685',1],u2:['board_pca9685',2],sonarL:['sensor_ultrasonic_l',0],sonarR:['sensor_ultrasonic_r',0],led:['led_strip',0],servoCap:['capacitor',0],sys:['battery',0],srv:['battery',1],f1:['battery',2],f2:['battery',3],f3:['battery',4]};
function contact(end){
  const {key,pin}=end;
  if(key==='mcu'){
    if(/USB/.test(pin))return v(0,.0014,.0272);
    const rows=[['3V3','GPIO1','GPIO2','GPIO3','GPIO10','GPIO11','GPIO12','GPIO13'],['GND','GND','GPIO43','GPIO44','GPIO18','GPIO17']];
    const row=rows.findIndex(r=>r.includes(pin));
    if(row>=0)return v(row===0?.0116:-.0116,-.001,-.01418+rows[row].indexOf(pin)*.00254);
  }
  if(key==='pca'){
    const ch=/CH(\d+)/.exec(pin);
    if(ch){const n=+ch[1];return v(((Math.floor(n/4)-1.5)*14+(n%4-1.5)*2.54)*.001,.00508,.0064);}
    return v(.0287,.004,-(['V+','VCC','SDA','SCL','/OE','GND'].indexOf(pin)-2.5)*.00254);
  }
  if(key.startsWith('servo-'))return v(.03055,0,({PWM:-1,'V+':0,GND:1}[pin]??0)*.00108);
  if(key==='u1'||key==='u2'){
    const n=Number(pin.match(/（(\d+)/)?.[1]??1),count=key==='u1'?12:3;
    return v(((n<=count?n-1:2*count-n)-(count-1)/2)*(key==='u1'?33:23)*.00052/(count-1),.001,n<=count?.0069:-.0069);
  }
  if(key.startsWith('sonar'))return v((['VCC','TRIG','ECHO','GND'].indexOf(pin)-1.5)*.00254,.004,.0081);
  if(key==='led')return v(-.0227,.001,({'5V':-.0025,DIN:0,GND:.0025}[pin]??0));
  if(key==='servoCap')return v(pin.includes('#2')?.006:-.006,-.003,pin.includes('负')?.0015:-.0015);
  if(key==='sys'||key==='srv')return v(pin==='+'?-.011:.011,.01,-.004);
  if(/^f[123]$/.test(key))return v(0,pin.startsWith('输入')?-.016:.016,0);
  return v(0,0,0);
}
export function createLoom(scene,nodes,servos){
  const group=new Group();scene.add(group);
  let points=[], pins=[],last,owner=group;
  const drawn=new Map();
  function release(layer){
    layer.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
    layer.clear();
  }
  function clear(){
    release(group);drawn.clear();pins=[];points=[];
  }
  function mesh(geom,color,position,lit=false){
    const obj=new Mesh(geom,new MeshStandardMaterial({color,emissive:lit?color:0,emissiveIntensity:.24,roughness:.52}));
    obj.position.copy(position);owner.add(obj);return obj;
  }
  function location(end){
    if(auxiliary[end.key])return nodes.get('battery').object.localToWorld(v(...auxiliary[end.key]));
    const instance=end.key.startsWith('servo-')?servos.find(s=>s.id===end.key.slice(6))?.object:null;
    if(instance)return instance.localToWorld(contact(end));
    const [part,i]=componentMap[end.key];return nodes.get(part).object.children[i].localToWorld(contact(end));
  }
  function update(guide){
    if(last===guide)return;
    last=guide;
    if(!guide){clear();return;}
    points=[];pins=[];
    const keep=new Set(guide.lines.map(item=>item.key));
    for(const [key,entry] of drawn){
      if(!keep.has(key)||entry.active!==(key===guide.active)){
        release(entry.layer);group.remove(entry.layer);drawn.delete(key);
      }
    }
    owner=group;
    if(!group.children.some(o=>o.isMesh))for(const [key,pos] of Object.entries(auxiliary)){
      mesh(new BoxGeometry(.065,.038,.05),key==='ledCap'?'#44423f':'#4b6857',nodes.get('battery').object.localToWorld(v(...pos)));
    }
    for(const item of guide.lines){
      const active=item.key===guide.active;
      const saved=drawn.get(item.key);
      if(saved){if(active){points=saved.points;pins=saved.pins;}continue;}
      owner=new Group();group.add(owner);
      const {from,to,via}=item.branch, a=location(from),b=location(to);
      for(const [end,p] of [[from,a],[to,b]]){
        const kind=contactType(end,item.wire);
        if(['jumper','usb','jr'].includes(kind)){
          const shape=kind==='usb'?[.046,.020,.029]:kind==='jr'?[.031,.020,.027]:[.018,.030,.018];
          mesh(new BoxGeometry(...shape),'#363938',p);
        }
        // Tied pins share a short local bridge on the adapter.
        const range=/（(\d+)[、–](\d+) 脚）/.exec(end.pin);
        if(range && ['u1','u2'].includes(end.key)){
          for(let n=+range[1]+1;n<=+range[2];n++){
            const q=location({...end,pin:'（'+n+' 脚）'}),mid=p.clone().lerp(q,.5);
            mid.y+=.013;
            mesh(new TubeGeometry(new CatmullRomCurve3([p,mid,q]),8,.0025,6,false),'#aaa497',v(0,0,0));
          }
        }
      }
      const path=[a];
      via.forEach((end,i)=>{
        const p=end.key?location(end):a.clone().lerp(b,(i+1)/(via.length+1)).add(v(0,.055,0));
        mesh(new BoxGeometry(.048,.025,.026),end.via?'#b29363':'#60665e',p);path.push(p);
      });
      path.push(b);
      for(let i=1;i<path.length;i++){
        const start=path[i-1],end=path[i],mid=start.clone().lerp(end,.5);
        mid.y+=Math.min(.22,.028+start.distanceTo(end)*.14);
        const curve=new CatmullRomCurve3([start,mid,end]);
        mesh(new TubeGeometry(curve,18,active?.010:.005,8,false),active?(jacket[item.wire.color]??'#666'):'#8b8274',v(0,0,0),active);
      }
      if(active){points=[a,b];pins=points.map((p,i)=>{const pin=mesh(new SphereGeometry(.032,14,10),i?'#e27d35':'#188f81',p,true);pin.userData.end=i;return pin;});}
      drawn.set(item.key,{layer:owner,active,points:active?points:[],pins:active?pins:[]});
    }
  }
  return {update,get points(){return points;},get pins(){return pins;},dispose(){clear();scene.remove(group);}};
}
