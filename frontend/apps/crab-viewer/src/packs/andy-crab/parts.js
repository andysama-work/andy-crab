export const categories = {
  shell: ['外壳', '#c53527'], claw: ['钳子', '#ad5130'], leg: ['腿部', '#916728'],
  board: ['主控 / 驱动', '#385479'], sensor: ['传感器', '#36776a'],
  power: ['电源', '#76528a'], light: ['灯效', '#aa486d'],
};
export const layers = [
  ['shell', '外壳与支架'], ['claws', '双钳机构'], ['legs', '行走机构 · 4 条腿'],
  ['control', '主控与驱动'], ['aux', '传感器与供电'],
];
export const sources = {
  lilygo: ['LILYGO 官方引脚图', 'https://github.com/Xinyuan-LilyGO/documentation/blob/master/en/products/t-display-series/t-display-s3/index.md'],
  nxp: ['NXP PCA9685 数据手册', 'https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf'],
  servo: ['TowerPro SG90 规格', 'https://towerpro.com.tw/product/sg90-analog/'],
  led: ['Worldsemi WS2812B-V5/W 数据手册', 'https://www.world-semi.com/web/userfiles/productfile/WS2812B_V5WDatasheet_V6.1_EN.pdf'],
};
const part = (id, name, layer, category, model, description, explodedPosition, refs = []) =>
  ({ id, name, layer, category, model, description, explodedPosition, refs });
export const parts = [
  part('shell_top', '顶部外壳', 'shell', 'shell', 'Jumper 上壳', '沿用 Jumper 的红色上壳，和整机外观一起等比定位。安装孔和内部净空需用样件确认。', [0, .39, -.04]),
  part('chassis_base', '底盘', 'shell', 'shell', 'Jumper 底壳', '深色底盘位于主控、驱动板和电源下面。', [0, -.32, -.03]),
  part('screen_mount', '屏幕支架', 'shell', 'shell', 'PETG · 3D 打印', '深色内嵌支架将 T-Display-S3 与表情窗对齐，装机时需复核 USB-C 接头空间。', [-.115, .22, .035]),
  part('sonar_housing', '声波探头外壳', 'shell', 'shell', 'PETG · 探头支撑', '深色底座用于定位左右超声波模块，实际探头开孔与净空以样件试装为准。', [.118, -.105, .03]),
  ...[['left', '左', -1], ['right', '右', 1]].map(([side, label, sign]) =>
    part('claw_' + side, label + '钳', 'claws', 'claw', 'SG90 · 铰接夹爪',
      label + '钳保留 Jumper 的完整前臂、钳体、夹持面和姿态。台架保留单通道接线，传动结构需用样件验证。', [sign * .445, .31, .025], ['servo', 'nxp'])),
  ...['l', 'r'].flatMap((side) => Array.from({ length: 2 }, (_, index) => {
    const n = index + 1;
    const label = side === 'l' ? '左' : '右';
    const sign = side === 'l' ? -1 : 1;
    return part('leg_' + side + n, label + (index ? '后腿' : '中腿'), 'legs', 'leg', 'Jumper 腿组 · Andy Crab 台架映射',
      '这条腿对应两只 SG90。台架驱动通道为 CH' + ((side === 'l' ? 0 : 4) + index * 2) + ' 和 CH' + ((side === 'l' ? 1 : 5) + index * 2) + '。最终关节分配需试装验证。',
      [sign * (index ? .36 : .335), index ? -.215 : -.01, -.075],
      ['servo', 'nxp']);
  })),
  part('board_esp32s3', 'ESP32 主控板', 'control', 'board', 'LILYGO T-Display-S3 · 非触屏版',
    '读取双路测距结果，向舵机驱动板发送步态与钳指目标，并驱动板载 ST7789V 表情屏。',
    [.115, .205, .045], ['lilygo', 'nxp']),
  part('board_pca9685', '舵机驱动板', 'control', 'board', 'PCA9685 · 16 路 12 位 PWM',
    '通过 I²C 接收动作指令，以独立 PWM 输出控制 8 个腿部舵机和 2 个钳子舵机。',
    [.102, .075, .005], ['nxp', 'servo']),
  ...[['l', '左', -1], ['r', '右', 1]].map(([side, label, sign]) =>
    part('sensor_ultrasonic_' + side, label + '超声波传感器', 'aux', 'sensor', 'HC-SR04P · 超声波测距',
      label + '侧探头发射声波并测量回波脉宽，主控据此估算前方障碍距离。双模块交替触发可减少串扰。',
      [sign * .06, -.063, .09])),
  part('battery', '电源模块', 'aux', 'power', '双路外接台架电源',
    '外置双路电源分别为逻辑与外围、舵机供电。展开可见两路电源与三支保险丝。',
    [-.105, -.16, .015], []),
  part('capacitor', '滤波电容', 'aux', 'power', '电源滤波电容组',
    '靠近舵机电源入口并联，用于缓冲多个舵机同时动作引起的母线电压波动。',
    [.131, -.045, .04]),
  part('led_strip', 'RGB 灯带', 'aux', 'light', 'WS2812 · 可寻址 RGB',
    '以一段灯带展示像素和焊盘，装配时沿机身周缘布置。每颗像素接收串行数据并向下一颗转发。',
    [-.082, .02, -.04], ['led']),
];
export const partsById = new Map(parts.map((part) => [part.id, part]));

export const layerDetails = {
  shell: { model: 'Jumper 外壳与 Andy Crab 支架', description: '上壳、底盘、屏幕支架与超声波探头外壳可独立查看。', 
    refs: [] },
  claws: { model: 'SG90 × 2 · 左右镜像钳', description: '两套连杆机构分别由独立舵机驱动，可单独控制开合。',
    refs: ['servo', 'nxp'] },
  legs: { model: 'Jumper 四足 · 左右各两条腿', description: '每侧有一条中腿和一条后腿。台架接线按每条腿两路显示，实际关节分配与步态待验证。',
    refs: ['servo', 'nxp'] },
  control: { model: 'LILYGO T-Display-S3 + PCA9685', description: '主控处理测距和步态，驱动板把 I²C 指令转换成多路 PWM。',
    refs: ['lilygo', 'nxp'] },
  aux: { model: 'HC-SR04P、WS2812、电源与滤波电容', description: '本层提供测距反馈、电源分配与环形状态灯。',
    refs: ['led'] },
};
