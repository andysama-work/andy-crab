import { bomCatalog, wiring } from './engineering';
import { partsById } from './parts';

export const servoChannels = wiring.filter((wire) => /^PWM_\d+$/.test(wire.net)).map((wire) => {
  const [, id] = wire.to.split(' ');
  const channel = Number(wire.net.slice(4));
  const group = wire.route[1];
  const legSlot = group.startsWith('leg_') ? ' · ' + (channel % 2 ? '通道 B' : '通道 A') : '';
  return { id, channel, group, name: partsById.get(group).name + legSlot, wire: wire.id };
});

const define = (title, sub, model, part, bom) => ({ title, sub, model, part, bom: bomCatalog.get(bom) });
export const devices = {
  mcu: define('ESP32 主控', 'LILYGO T-Display-S3', 'mcu', 'board_esp32s3', 'MCU'),
  pca: define('PWM 驱动板', 'PCA9685 · Adafruit 815', 'pca', 'board_pca9685', 'PCA'),
  servos: define('SG90 舵机', 'TowerPro · 台架规划 10 路', 'servo', null, 'SRV'),
  sonarL: define('左超声波', 'HC-SR04P · TRIG / ECHO', 'sonar', 'sensor_ultrasonic_l', 'SONAR'),
  sonarR: define('右超声波', 'HC-SR04P · TRIG / ECHO', 'sonar', 'sensor_ultrasonic_r', 'SONAR'),
  led: define('RGB 灯带', 'WS2812 · 5 V / DIN / GND', 'led', 'led_strip', 'LED'),
  u1: define('U1 升电平', 'SN74LVC8T245 · 3.3 V → 5 V', 'u1', null, 'U1'),
  u2: define('U2 回波缓冲', 'SN74LVC2G17 · 输出 3.3 V', 'u2', null, 'U2'),
  sys: define('逻辑与外围电源', 'PS_SYS · 5.0 V', 'supply', 'battery', 'PS_SYS'),
  srv: define('舵机独立电源', 'PS_SRV · 4.8 V', 'supply', 'battery', 'PS_SRV'),
  f1: define('F1 主控保险', '逻辑 5 V 支路', 'fuse', 'battery', 'FUSE_F1'),
  f2: define('F2 舵机保险', '舵机 4.8 V 支路', 'fuse', 'battery', 'FUSE_F2'),
  f3: define('F3 外围保险', '超声波与灯带 5 V 支路', 'fuse', 'battery', 'FUSE_F3'),
  cutoff: define('舵机断电开关', '直流支路串联开关', null, 'battery', 'SW_SRV'),
  servoBus: define('舵机电源母线', '4.8 V 功率支路', null, 'battery'),
  star: define('共地点', '星形 GND · 0 V', null, 'battery'),
  logicGround: define('逻辑地', 'GND · 0 V', null, 'battery'),
  servoCap: define('舵机滤波', '两只 1000 µF 并联', 'cap', 'capacitor', 'CAP'),
  ledCap: define('灯带滤波', '470 µF', 'cap', 'capacitor', 'CAP'),
  ...Object.fromEntries(servoChannels.map(({ id, channel, group, name }) =>
    ['servo-' + id, define(name, 'SG90 · CH' + channel, 'servo', group, 'SRV')])),
};

function node(key, pin) {
  if (!devices[key] || !pin) throw new Error('接线图端点缺少部件或引脚：' + key);
  return { key, pin };
}

function parseEndpoint(value) {
  const servo = /^SRV (\S+) (.+)$/.exec(value);
  if (servo) return node('servo-' + servo[1], servo[2]);
  const head = /^(MCU|PCA|U1|U2|SONAR L|SONAR R|LED|PS_SYS|PS_SRV|F[123]|舵机配电|CAP 舵机电解)\s*(.*)$/.exec(value);
  const keys = { MCU: 'mcu', PCA: 'pca', U1: 'u1', U2: 'u2', 'SONAR L': 'sonarL', 'SONAR R': 'sonarR',
    LED: 'led', PS_SYS: 'sys', PS_SRV: 'srv', F1: 'f1', F2: 'f2', F3: 'f3', '舵机配电': 'servoBus', 'CAP 舵机电解': 'servoCap' };
  if (head) return node(keys[head[1]], head[2]);
  if (value === '星形 GND') return node('star', 'GND');
  if (value === '逻辑 GND') return node('logicGround', 'GND');
  throw new Error('无法映射接线端点：' + value);
}

// The matrix groups certain rows by electrical net. Fan out compound rows so
// that every destination remains individually visible; stages model real series components.
const specials = {
  W039: ['sys:+', [['f1:输入'], ['f3:输入']]],
  W044: ['srv:+', [['f2:输入 → 输出', 'cutoff:输入 → 输出', 'servoBus:+']]],
  W048: ['f3:输出', [['u1:VCCB（23、24 脚）'], ['sonarL:VCC'], ['sonarR:VCC'], ['led:5V'], ['ledCap:正极']]],
  W049: ['mcu:3V3', [['pca:VCC'], ['u1:VCCA（1 脚）'], ['u2:VCC（5 脚）'], ['u1:DIR（2 脚）']]],
  W050: ['mcu:3V3', [['@10 kΩ 上拉', 'pca:/OE']]],
  W051: ['star:GND', [['pca:GND'], ['u1:GND（11–13 脚）'], ['u2:GND（2 脚）'], ['sonarL:GND'], ['sonarR:GND'], ['led:GND'], ['ledCap:负极']]],
  W052: ['logicGround:GND', [['u1:/OE（22 脚）'], ['u1:A4–A8（6–10 脚）']]],
  W057: ['u1:B3（19 脚）', [['@330 Ω 串联', 'led:DIN']]],
  W058: ['u1:A1 / A2 / A3（3 / 4 / 5 脚）', [['@10 kΩ ×3 · 各脚独立', 'logicGround:GND']]],
  W059: ['u1:B4–B8（18–14 脚）', [['@10 kΩ ×5 · 各脚独立', 'logicGround:GND']]],
  W060: ['u1:VCCA（1 脚）', [['@100 nF · 去耦', 'u1:GND（11–13 脚）']]],
  W061: ['u1:VCCB（23、24 脚）', [['@100 nF + 1 µF · 并联去耦', 'u1:GND（11–13 脚）']]],
  W062: ['u2:VCC（5 脚）', [['@100 nF · 去耦', 'u2:GND（2 脚）']]],
};
function stage(value) {
  if (value.startsWith('@')) return { via: value.slice(1) };
  const end = value.indexOf(':');
  return node(value.slice(0, end), value.slice(end+1));
}

export const connections = wiring.map((wire) => {
  const special = specials[wire.id];
  const from = special ? stage(special[0]) : parseEndpoint(wire.from);
  const paths = special ? special[1].map((path) => path.map(stage)) : [[parseEndpoint(wire.to)]];
  return { ...wire, fromPin: from, paths, devices: new Set([from.key, ...paths.flat().map((end) => end.key).filter(Boolean)]) };
});

const numberOf = (item) => Number(item.id.slice(1));
export const signalPairs = [
  ['左超声触发', ['W003','W053']],
  ['左超声回波', ['W054','W004']],
  ['右超声触发', ['W005','W055']],
  ['右超声回波', ['W056','W006']],
  ['灯带数据', ['W007','W057']],
];
export const circuits = {
  control: { label: '主控与驱动', parts: ['mcu','pca'], first: 'W001',
    description: '看 GPIO18 / GPIO17 怎样把 I²C 指令送到 PCA9685，并用 /OE 控制 PWM 输出。',
    includes: ({ id }) => ['W001','W002','W008','W049','W050'].includes(id) },
  servos: { label: '十路舵机', parts: ['pca','servos','srv','servoBus'], first: 'W009',
    description: '每只舵机都有 PWM、4.8 V 和 GND 三根线。PCA9685 提供信号，4.8 V 端与回流端接独立配电。',
    includes: (wire) => numberOf(wire) >= 9 && numberOf(wire) <= 38 || ['W044','W045','W046','W047'].includes(wire.id) },
  sensors: { label: '测距与灯效', parts: ['mcu','u1','u2','sonarL','sonarR','led'], first: 'W003',
    description: 'TRIG 和灯带数据经 U1 升到 5 V；ECHO 经 U2 缓冲为 3.3 V，再回到 ESP32。',
    includes: (wire) => signalPairs.some(([, ids]) => ids.includes(wire.id)) || ['W048','W049','W051','W052','W058','W059','W060','W061','W062'].includes(wire.id) },
  power: { label: '供电与共地', parts: ['sys','srv','f1','f2','f3','cutoff','star','servoCap','ledCap'], first: 'W039',
    description: '5.0 V 分为主控和外围支路，舵机用独立 4.8 V 电源，两路负极在星形 GND 汇合。',
    includes: (wire) => wire.power },
  all: { label: '全部接线', parts: ['mcu','pca','servos','sonarL','sonarR','led','u1','u2','sys','srv'], first: 'W001',
    description: '按编号、引脚、通道、信号或器件查找原始接线条目。',
    includes: () => true },
};

export function wireColor(wire) {
  if (wire.net === 'GND') return '#51483e';
  if (wire.power) return '#b84336';
  if (wire.net.startsWith('PWM')) return '#ac5908';
  if (wire.net.startsWith('ECHO')) return '#24735b';
  if (wire.net === 'I2C_SDA') return '#2b65a9';
  if (wire.net === 'I2C_SCL') return '#8b6615';
  return '#7653a0';
}
