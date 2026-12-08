import { devices } from './hardware-data';

// Each drawing is one physical branch. The matrix groups some independent
// terminations and parallel components under a single wire number.
export function physicalBranches(wire) {
  const make = (from, via, to) => ({from, via, to});
  if (['W053','W054','W055','W056','W057'].includes(wire.id)) {
    const path=wire.paths[0], receiver=path.at(-1);
    return [make(wire.fromPin,path.slice(0,-1),receiver),
      make(receiver,[{via:'10 kΩ 下拉电阻'}],{key:'logicGround',pin:'GND'})];
  }
  if (wire.id === 'W058' || wire.id === 'W059') {
    const input = wire.id === 'W058';
    return Array.from({length:input ? 3 : 5},(_,i) =>
      make({key:'u1',pin:input ? `A${1+i}（${3+i} 脚）` : `B${4+i}（${18-i} 脚）`}, [{via:'10 kΩ 电阻'}],wire.paths[0].at(-1)));
  }
  if (wire.id === 'W061') return ['100 nF','1 µF'].map(value =>
    make(wire.fromPin,[{via:value+' 陶瓷电容'}],wire.paths[0].at(-1)));
  if (['W046','W047'].includes(wire.id)) return [1,2].map(i =>
    make(wire.fromPin,[],{...wire.paths[0][0],pin:'1000 µF #'+i+' · '+wire.paths[0][0].pin}));
  if (wire.id === 'W052') return ['/OE（22 脚）',...Array.from({length:5},(_,i)=>`A${4+i}（${6+i} 脚）`)].map(pin=>make(wire.fromPin,[],{key:'u1',pin}));
  return wire.paths.map(path => make(wire.fromPin,path.slice(0,-1),path.at(-1)));
}

export const terminalName = end => devices[end.key]?.title ?? end.via;
export function contactType(end,wire) {
  if (end.via) return 'pad';
  if (end.key.startsWith('servo-')) return 'jr';
  if (end.key==='mcu' && wire.connector.includes('USB-C')) return 'usb';
  if (end.key==='led') return wire.id==='W057' ? 'keyed' : 'pad';
  if (['servoCap','ledCap','u1','u2','logicGround'].includes(end.key)) return 'pad';
  if (['sys','srv','f1','f2','f3','cutoff','star','servoBus'].includes(end.key)) return 'terminal';
  return 'jumper';
}
export const jacket = {蓝:'#307ed4',黄:'#e8b923',白:'#f1eee5',绿:'#268153',橙:'#df7829',红:'#ce4436',黑:'#33363a','棕/黑':'#694432',红白:'#ca4638','—':'#ababa6'};
