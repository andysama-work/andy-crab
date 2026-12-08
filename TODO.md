# Andy Crab 工程 TODO

首版目标：有线台架原型。任务完成以代码构建结果或实物测量记录为依据。

| 顺序 | 状态 | 任务 | 完成条件 |
| --- | --- | --- | --- |
| 1 | 完成 | 建立工程基线 | 采购 BOM、GPIO/PWM、接线、电源预算和验收清单均可定位，零件 ID 与 GLB 一致 |
| 2 | 完成（构建） | 台架诊断固件 | 已从 CSV 生成引脚表，完成单路短时 PWM、测距诊断与停机路径，目标板 `pio run` 成功；实物行为由后续验收验证 |
| 3 | 验收准备完成，待接板 | 板卡、保护和信号验收 | [T01 测点与录入检查](embedded/projects/crab-controller/docs/bench-results-r01.md#t01-首次上电测量)和 [T02/T03 串口采集](embedded/projects/crab-controller/docs/bench-results-r01.md#t02t03-串口采集)已备。实测供电、OE 和 PWM，完成 T01–T03 |
| 4 | 台架固定板与试片已备，待实物 | 孔位、样件和十路舵机校准 | 已备 [Adafruit 815 台架固定板、孔位试片及紧固件记录](models/mechanical-crab/references/mechanical-fit-r01.md)与[校准记录工具](embedded/projects/crab-controller/docs/bench-bringup.md#校准记录)。打印试装后出整机托盘图，冻结紧固件并完成 T04 |
| 5 | 已备独立及联合负载工具，待实物 | 电源预算和配电冻结 | 已备 [T07 四档满白](embedded/projects/crab-controller/docs/bench-bringup.md#t07-满白负载记录)和 [T05 联合负载](embedded/projects/crab-controller/docs/motion-interlock-r01.md#t05-联合负载)；仍需实测峰值、压降、温升和保护动作，更新预算及 SKU |
| 6 | 固件和互锁原型接线已备，待实测 | 运动和状态固件 | [整机联调环境](embedded/projects/crab-controller/docs/motion-interlock-r01.md#整机联调构建)支持烧录前离线检验动作表时序、T08 十周期、T09 单钳五周期和 T10 十分钟；[互锁逐脚接线](embedded/projects/crab-controller/docs/motion-interlock-r01.md#原型器件与逐脚接线)已列 T13 测点；动作与硬件仍需完成 T06–T10/T13 实测 |
| 7 | 验收工具及故障手册已备，依赖 3–6 实测 | 整机验收和故障收敛 | [验收记录](embedded/projects/crab-controller/docs/bench-results-r01.md#整机证据归档)可逐项校验 T01–T13，并支持 T06 串口批量采集。[故障手册](embedded/projects/crab-controller/docs/troubleshooting-r01.md)关联停机原因、测点和复测项；实测后归档失败及修复证据 |
| 8 | Chrome 回归通过，待实测定版 | Viewer 接入 | 采购、接线、供电和六步装配指引均读取共享规格，已校验 20 个 GLB ID。接线矩阵中的 15 条记录可在模型上连出已建模端点，示意线随视角和滑块更新。Chrome 已验证模型交互、接线、装配导航及 390 px 触屏布局。随实物验收结果更新发布基线 |

首轮只使用低速、有线、可人工断电的台架配置。机载电池方案、额定夹持力与批量制造另行评审。验收编号见 [装配与验收清单](shared/specs/assembly_checklist.md)。

## 台架采购与到货验证

- [x] 在 [BOM](shared/specs/bom.csv) 登记两路电源的精确候选 SKU，以及带独立 SKU 的 5 V 超声波替代样件。
- [x] 登记 F1、F2、F3、保险座和台架手动断电开关的候选料号，记录 [F2 限流配合的验收条件](shared/specs/power_budget.md#线束储能与保护)。
- [ ] 记录两路电源铭牌及配对端子额定值，完成 [电源候选验证](shared/specs/power_budget.md#台架电源候选与验证)，用 T01、T05、T07 的证据冻结选型。
- [ ] 取得 HC-SR04P 主选样件的可追溯 SKU，或试装 SparkFun SEN-15569。记录接插件方向、探头孔位与 ECHO 电平，再做 T06 双探头测试。
