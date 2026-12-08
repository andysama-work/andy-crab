# 机器人数字孪生说明书

在本目录运行 `npm ci` 和 `npm run dev`。生产构建使用 `npm run build`，本机预览使用 `npm run preview`。

## 平台与内容包

默认入口打开 Andy Crab 的结构拆解。通过页首切换机器人，或分享具体零件，例如 `#robot/jumper/structure-explorer?part=RM_thigh_link`。原有 `#guide`、`#learn`、`#walk` 等链接继续打开 Andy Crab 专项工作台。

- `src/core` 管理路由、选中状态、主题、模块注册和场景生命周期。公共接口见 `contracts.d.ts`。
- `src/modules` 包含六个按需加载的模块。模块通过 SceneAPI 设置爆炸强度、可见性、相机、选中零件、信号路径和动作。
- `src/packs/andy-crab` 将项目共享的 BOM、接线矩阵和装配步骤适配为 RobotManifest。动作来自 Jumper 参考模型，实物关节分配待试装。
- `src/packs/jumper/manifest.json` 是纯数据的第二包，使用原版 41 个连杆。当前包收录结构、动作和导览；电气和采购数据为空。

## 接入机器人

在 `src/packs/<id>/` 建立 `manifest.json`，并放入模型、动作和关节资源。目录名与 manifest 的 id 一致。以 Jumper 包为例，资源路径相对 manifest；各部件 id 对应 GLB 节点名，也可用 node 指定映射。offset 为节点局部坐标下的展开位移，explodedPosition 为绝对展开位置。无动作的模型可提供空的 joints、motions，不需要 rig。轨迹 JSON 采用现有采样格式；rig 文件包含根节点 base、previewHeight 和父子关节表。新增包由 Vite 自动发现，重新构建即可使用。

跨零件的 trace、诊断与装配步骤使用零件 id 引用。资料缺失时保留空数组。运行 `npm run verify:packs` 核对实际 GLB、关节、动作帧和模块边界。通过 `npm run compress:models` 可以从项目中的 Andy Crab 源文件重新生成 Meshopt 压缩副本。

## 硬件与接线

顶部的“硬件与接线”或网址的 `#hardware` 打开电气工作台。整机零件详情的“查看硬件与引脚图”会定位对应器件，工作台中的“在整机中定位”可以再跳回爆炸视图。

接线图读取共享 `wiring_matrix.csv` 的全部记录。多端点记录在图上分支显示，电阻、保险、开关和去耦电容作为路径中的元件显示。器件的型号与采购状态读取 `bom.csv`，GPIO 和 PWM 引脚表读取 `pin_map.csv`。舵机按 CH0–CH9 独立查看，三线视图显示 PWM、4.8 V、GND 端点。

工程示意模型来自 [Blender 硬件资产](../../../models/mechanical-crab/references/electronics/README.md)。整机爆炸模式下的 SG90 位置说明台架分组，安装位、孔位和传动待样件确认。

## 舵机与动作

顶部的“舵机与动作”切换到 Jumper 关节演示。橙色圆柱标记 URDF 中的 22 个驱动轴。选择一个关节后，可以在预设动作中读它的指令角度，或用“单关节”滑块观察下游结构随轴旋转。

挥钳、鞠躬、伸钳和敬礼使用 Jumper 仓库中的指令轨迹，按 50 Hz 重采样，保留动作和机身姿态。网页使用 Jumper 的关节轴、关节父子链和视觉网格。单关节滑块范围来自用于外观的设计版 URDF。完整动作回放保留源轨迹的值。

动作演示展示 Jumper 的运动方式。Andy Crab 台架的 SG90、PCA9685 和安装定义仍见结构拆解、采购和接线资料。实体舵机安装与动作适配需要单独验证。

重新导入本机资源可运行 `python tools/import_jumper_motion.py <jumper> <jumper-design>`。动作参考来自 Jumper 提交 `198686eac0d188815d0943e9fee50de415edc80a` 的 `tasks/jumper/gesture_*/media`。每份 JSON 都保留上游轨迹的来源和 SHA-256。
