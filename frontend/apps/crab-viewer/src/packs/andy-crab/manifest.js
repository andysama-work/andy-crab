import { circuits, connections, devices, servoChannels, signalPairs, wireColor } from './hardware-data';
import { contactType, jacket, physicalBranches, terminalName } from './harness-data';
import model from '../../assets/models/mechanical_crab.glb?url';
import kit from '../../assets/models/hardware.glb?url';
import { parts as sourceParts, layers } from './parts';
import { assembly, bomCatalog, procurementByPart } from './engineering';
import { joints, motions, kinematics as rig } from './reference-motion';
const previews = Object.fromEntries(Object.entries(import.meta.glob(
  '../../../../../../models/mechanical-crab/references/electronics/previews/*.png',
  { eager: true, import: 'default', query: '?url' },
)).map(([path, url]) => [path.split('/').at(-1).replace('.png', ''), url]));
const chain = ['board_esp32s3', 'board_pca9685', 'leg_r1'];
const parts = sourceParts.map((p) => ({
  ...p,
  layer: new Map(layers).get(p.layer),
  bom: procurementByPart.get(p.id).map((b) => b.id),
}));
export default {
  id: 'andy-crab',
  name: 'Andy Crab',
  revision: assembly.revision,
  description: '四足双钳台架 · 双路测距、十路舵机与独立配电。',
  model,
  parts,
  rig,
  joints,
  motions,
  motionNote: '动作使用 Jumper 22 轴参考模型；Andy Crab 的十路舵机映射待实机校准。',
  bom: [...bomCatalog.values()],
  wires: connections,
  wiringBench: {
    circuits,
    devices,
    servoChannels,
    signalPairs,
    wireColor,
    contactType,
    jacket,
    physicalBranches,
    terminalName,
    previews,
  },
  assembly: assembly.steps,
  hardware: {
    asset: kit,
    attachments: servoChannels.map(({ channel, group }) => ({
      parent: group,
      template: 'servo',
      name: 'SG90 · CH' + channel,
      offset: [
        channel < 8 ? (channel % 2 ? 0.028 : -0.028) : 0,
        channel < 8 ? 0.088 : 0.13,
        channel < 8 ? -0.02 : -0.025,
      ],
      yaw: group.startsWith('leg_l') || group === 'claw_left' ? -0.35 : 0.35,
      minExplode: 0.08,
    })),
    groups: {
      board_esp32s3: [['mcu', 0, 0, -0.018, Math.PI / 2, Math.PI / 2]],
      board_pca9685: [
        ['pca', 0, 0, 0],
        ['u1', -0.021, 0, 0.026],
        ['u2', 0.019, 0, 0.026],
      ],
      sensor_ultrasonic_l: [['sonar', 0, 0, 0, Math.PI / 2]],
      sensor_ultrasonic_r: [['sonar', 0, 0, 0, Math.PI / 2]],
      led_strip: [['led', 0, 0, 0]],
      capacitor: [['cap', 0, 0, 0]],
      battery: [
        ['supply', -0.025, 0, 0],
        ['supply', 0.025, 0, 0],
        ...[-0.024, 0, 0.024].map((x) => ['fuse', x, 0, 0.035, Math.PI / 2]),
      ],
    },
    transfer: [{ from: 'board_esp32s3', to: 'shell_top', materials: ['URDF color 1', 'Crab | cyan'] }],
  },
  traces: [
    {
      id: 'ch5',
      name: '右中腿 · CH5',
      route: chain,
      note: 'ESP32 通过 I²C 设置 PCA9685，驱动板从 CH5 的 S 针向右中腿发出 PWM。舵机电源由独立母线提供。',
    },
  ],
  diagnostics: [
    {
      id: 'no-pwm',
      title: '主控正常，舵机无响应',
      parts: ['battery', 'board_pca9685', 'leg_r1'],
      check: '检查舵机配电支路、共地与 CH5 的 PWM 输出。',
      resolution: '恢复独立供电，核对 S 针和 /OE，再进行单舵机测试。',
    },
  ],
  tour: [
    { title: '打开机身', parts: ['shell_top'], explode: 0.6, text: '抬起上壳，找到显示支架和主控板。' },
    {
      title: '追踪右中腿指令',
      parts: chain,
      trace: 'ch5',
      explode: 0.85,
      text: '沿信号路径从主控经过驱动板，到达腿部舵机。',
    },
    {
      title: '检查独立供电',
      parts: ['battery', 'capacitor'],
      explode: 0.9,
      text: '舵机负载由独立母线供电，台架通电前先核对接地与极性。',
    },
  ],
  lessons: [{ id: 'intro', name: '互动入门与 CH5 实操', parts: chain, href: '#learn' }],
  resources: [
    { href: '#guide', name: '整机逐根接线' },
    { href: '#walk', name: '步态赛道' },
    { href: '#hardware', name: '器件与接头工作台' },
    { href: '#structure', name: '详细拆解与通道隔离' },
  ],
};
