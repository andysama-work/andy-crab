# Andy Crab R0.1 台架电源预算

## 用途与边界

首版目标是完成有线台架原型，能显示状态、低速走行、检测近障并停步、演示空载夹爪开合。夹爪额定夹持力、自主避障策略和机载电池续航留待后续实测定义。以下电流为设计预算，所有器件采购与装机放行条件见 [BOM](bom.csv) 和 [装配验收](assembly_checklist.md)。

```text
PS_SYS 5.0 V / ≥4 A
  ├─ F1 → LOGIC_5V → T-Display-S3 USB-C → MCU_3V3 → PCA9685 VCC、U1 A 侧、U2
  └─ F3 → AUX_5V   → 灯带、U1 B 侧、两只超声模块
PS_SRV 4.8 V / ≥12 A
  └─ F2 → 舵机断电开关 → SERVO_4V8 → 外置分配母线 → 十根单舵机支路
共同参考：星形 GND。各支路回流到星点，舵机电流不流经 PCA9685 或主控排针。
```

## 设计电流

| 负载 | 数量 | 单件预算 | 支路预算或小计 | 依据和待测项 |
| --- | ---: | ---: | ---: | --- |
| T-Display-S3 板、屏幕及 Wi-Fi | 1 | 0.75 A | 0.75 A | USB-C 侧设计预留，实测启动、全背光及无线发射峰值 |
| PCA9685 逻辑与 3.3 V 接口电路 | 1 组 | 0.05 A | 0.05 A | 按 5 V 输入侧预留，测 3V3 整轨与实际板载稳压器余量 |
| SG90 | 10 | 0.90 A | 9.00 A | 单只堵转上限暂估，原厂页未给堵转电流；以样件及供应商数据替换 |
| RGB 像素 | 30 | 0.06 A | 1.80 A | 全白保守估算，实际批次需实测 |
| 超声模块与 5 V 侧接口 | 1 组 | 0.08 A | 0.08 A | 两只超声与 U1 B 侧合计预留 |
| F1 / F3 同时使用 | — | — | 2.68 A | 乘 1.25 得 3.35 A，PS_SYS 选 ≥4 A |
| 舵机极端同时峰值 | — | — | 9.00 A | 乘 1.25 得 11.25 A，PS_SRV 选 ≥12 A |

9 A 是预算工况。十路同时动作压力测试用自由行程或缓慢加载，禁止人为锁死十个舵机。单件堵转数据优先向供应商索取；若必须实测，由台架负责人使用独立限流、短脉冲采集及温度监控，发现异常立刻切断。若任一样件超过预算，重新计算并核对电源、线束、接插件、保护和供电压降。选型时确认电源的持续功率、瞬态限流、额定输出接口和降额条件，使用封闭式低压输出设备。

## 台架电源候选与验证

| 支路 | 候选 SKU | 接口及实测要求 |
| --- | --- | --- |
| PS_SYS | MEAN WELL GST60A05-P1J | 额定 5 V / 6 A，原厂电压精度 ±5%，最大纹波与噪声 120 mVpp。使用 5.5 × 2.1 mm、中心正 P1J 配对件，母座及转接线持续额定值至少 4 A。空载按 T01 核对 USB-C 和 AUX，随后在 2.68 A 预算负载及 3.35 A 含余量负载下记录实际端电压、纹波和接插件温升。额定 6 A 不能替代对整条转接路径的验证。 |
| PS_SRV | B&K Precision 1902B-220V | 核对输入铭牌与当地台架电源。后部主输出 1–60 V / 0–15 A，前部辅助端子额定 5 A。使用后部端子，先用万用表确认输出 4.8 V，并按设备手册设置限流。用独立负载验证 4.8 V 下的 12 A 供电能力及压降，随后按 T05 逐级接入舵机，记录限流是否误触发及负载阶跃恢复。 |

舵机电源可优先复用已有的同等台架仪器。接入负载前核对两路低压输出与机壳保护地的关系，按接线矩阵在 GND 星点建立共同参考，并按设备手册保持保护接地。分别记录候选型号、铭牌、端子额定、限流设置和台架读数，用 T01、T05、T07 结果决定是否冻结选型。

## 线束、储能与保护

- [BOM](bom.csv) 已逐项列出 F1/F2/F3、保险座及手动断电开关的台架候选料号。F1/F2/F3 均采用同尺寸保险座，以丝印和线号记录每路电流额定值。保险座自带蓝色 16 AWG 引线，装在正极时在两端加红色标识，做好绝缘及应力释放。
- 按 Eaton ABC 的典型冷态电阻估算，仅保险丝在预算工况会产生额外压降。F1 为 `0.80 A × 0.131 Ω ≈ 0.105 V`，F3 为 `1.88 A × 0.047 Ω ≈ 0.088 V`，F2 为 `9.00 A × 0.0068 Ω ≈ 0.061 V`。到货后用电源端和负载端同时测量，并记录保险座、开关、线束的温升及带载压降。[Eaton ABC 技术数据](https://www.eaton.com/content/dam/eaton/products/electronic-components/resources/data-sheet/eaton-abc-fast-acting-ceramic-tube-fuses-data-sheet.pdf)
- 对 12 A F2，原厂给出的 135% 工况对应 16.2 A，最长开断时间可达 60 分钟。15 A 台架电源也可能限流或折返，F2 单独无法保证在故障下及时断开。用独立受控负载验证电源限流、关断响应及母线温升，评估母线和单舵机支路能承受的故障电流与持续时间。必要时补独立电子保护，再通舵机负载。[Eaton ABC 时间-电流数据](https://www.eaton.com/content/dam/eaton/products/electronic-components/resources/data-sheet/eaton-abc-fast-acting-ceramic-tube-fuses-data-sheet.pdf)
- NKK S1A 的 20 A 数据对应直流阻性负载。W044 接实际舵机与输入电容前，分级验证开关压降、合闸浪涌和分断能力。该型号只有一组主触点。T13 联动版仍需核定具独立常闭辅助反馈的开关或接触器。[NKK S 系列规格](https://www.nkkswitches.com/pdf/stogglesmedcap-1.pdf#page=2)
- PS_SRV 到配电的短线初选 18 AWG，母线端子与开关 ≥15 A DC。每只舵机独立使用短 22 AWG 供电支线和匹配的 JR 压接件。F3 按实测压降使用短 22 AWG 或更粗线，PCA 信号线单独布线。用线长、温升、束线与接触电阻实测决定最终规格。
- 舵机配电处以两只 1000 µF 并联起步，额定 ≥10 V，按极性接在 F2、断电开关之后。灯带输入端初选 470 µF / ≥10 V。U1 的 VCCA、VCCB 与 U2 的 VCC 各配 100 nF，U1 VCCB 另并联 1 µF，位置见接线矩阵 W060–W062。以 ΔV≈I·Δt/C 估算，2000 µF 对 2 A、0.2 ms 单次阶跃约为 0.20 V，另计 ESR 与导线压降。电容不能承担持续过载。
- 应急断电开关切断舵机正极，保留逻辑供电便于记录。舵机信号 /OE 默认禁用，复位期间在实物 PCA 模块端测量。接线与 USB 电源互锁见 [接线矩阵](wiring_matrix.csv)。机载电池、充电和稳压方案单独评审后才能进入 BOM。
- 记录电源端、最远舵机插头、USB-C VBUS、3V3 与灯带末端的最低及最高电压，同时记录电流峰值、峰宽、线路压降、环境温度、线束温升、保护动作和 MCU 重启次数。判定表见 [装配清单](assembly_checklist.md)。

## 原厂资料

- [TowerPro SG90 工作电压与接口](https://towerpro.com.tw/product/sg90-analog/)
- [MEAN WELL GST60A 规格书](https://www.meanwell.com/Upload/PDF/GST60A/GST60A-SPEC-CN.PDF)
- [B&K Precision 1902B 订货规格](https://www.bkprecision.com/products/power-supplies/1902B?region_code=eu) · [1900B 系列仪器手册](https://bkpmedia.s3.us-west-1.amazonaws.com/downloads/manuals/en-us/1900B_Series_manual.pdf)
- [Adafruit PCA9685 模块与接线资料](https://www.adafruit.com/product/815)
- [NXP PCA9685 芯片数据手册](https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf)
- [Adafruit 1376 灯带规格](https://www.adafruit.com/product/1376)
