# R0.1 首轮台架验收记录

状态：待接板。判定依据见 [工程装配与验收清单](../../../../shared/specs/assembly_checklist.md)。测试时断开 F2 和舵机插头。记录时保留波形原文件和串口日志。

日期 ___　样机号 ___　MCU 板修订 ___　PCA 模块修订 ___　固件构建或哈希 ___　记录人 ___

电源/限流值 ___　万用表 ___　示波器/探头倍率 ___　环境温度 ___

| 项目 | 记录内容 | 实测 | 结论 / 证据 |
| --- | --- | --- | --- |
| T01 断电 | VBUS 供电路径、共地连续性、极性、舵机插头断开 | 待测 | — |
| T01 空载 | MCU USB-C、AUX_5V、独立舵机源空载电压、MCU_3V3 | 待测 | — |
| T02 总线 | `scan` 地址、`init` 和 `status` 输出 | 待测 | — |
| T02 上电和复位 | 冷启动、按复位、USB 断开重连时 PCA 实物 OE 与任一 PWM 波形；保存触发前后 | 待测 | — |
| T02 板载屏 | 保存自检画面、PCA 正常与断电拔下 PCA 后的故障画面；接回并执行 `init` 观察恢复 | 待测 | — |
| T03 寄存器读回 | 保持 F2 断开，保存 `frame-check` 串口输出与 OE 波形，确认 CH0–15 恢复 FULL OFF | 待测 | — |
| T03 激活通道 | 给 CH0–9 逐路发 1500 µs，记录实际周期、脉宽和使能时长 | 待测 | — |
| T03 未激活通道 | 测 CH10–15 始终禁用；测未选通通道无脉冲 | 待测 | — |
| T03 停止 | 记录软件超时和 `stop` 后 OE 回高及 PWM 停止波形 | 待测 | — |

### PWM 逐路记录

每路写一行，通道与零件对应关系统一取自 [GPIO/PWM 表](../../../../shared/specs/pin_map.csv)。

| 通道 / 零件 ID | 频率 Hz | 脉宽 µs | 使能 ms | 波形文件 | 结论 |
| --- | ---: | ---: | ---: | --- | --- |
| 待填 | — | — | — | — | 待测 |

故障现象与复现条件 ___　修正 ___　复测证据 ___　验收人 ___

## 整机证据归档

完成现场测量后，按样机保存原始串口日志、示波器文件、照片与校准记录。在 `embedded/projects/crab-controller` 目录运行：

```powershell
New-Item -ItemType Directory -Force .\tests\records\sample-01
python tools/acceptance_evidence.py init tests/records/sample-01/acceptance.json
python tools/acceptance_evidence.py check tests/records/sample-01/acceptance.json
```

逐项往 `tests.T01` 到 `tests.T13` 数组追加尝试记录，每条填写 `date`（YYYY-MM-DD）、`status`（`pass` 或 `fail`）、`conditions`、`actual`、`reviewer` 和 `evidence`（相对于 JSON 目录的文件路径数组）。失败记录需填写 `remediation`，随后通过的复测填写 `fix_verified`，注明验证了何种修复。保留旧失败和原始文件。

`check` 报告待测、仍失败和缺失附件。全部结构检查通过后，它输出附件的 SHA-256 供归档。初始化时摘要同时覆盖验收清单和 T01 电压规格。若其中一份改变，先评审变化影响再迁移记录。放行仍由验收人逐项对照原始测量和判定条件。

### T01 首次上电测量

1. 断开两路电源，保持 F2 和十只舵机插头断开，拔掉 USB 数据线。按 W041–W045 核对地线连续性、端子极性和 USB VBUS 的供电路径。保持两路电源处于各自的独立低压输出。
2. 使用正式线束按分支上电，记录 USB-C VBUS 和 AUX。使用 USB-C 测试转接件或板上确认过的 VBUS 测点。AUX 在 F3 输出侧测量，保持灯带和探头未接。随后记录 MCU 3V3，作为后续 PCA 诊断读数。
3. F2 继续断开，独立开启舵机电源，在其输出端测空载电压。测完关断。正向测量以对应输出地为参考，保留仪表原始记录。

| 字段 | 对应测点或确认项 |
| --- | --- |
| `usb_vbus` | W040，主控端 USB-C VBUS 对 GND |
| `aux_5v` | W048，F3 输出对星形地 |
| `servo_supply_unloaded` | W044，F2 上游的独立舵机源输出端正负极 |
| `mcu_3v3_observed` | W049，MCU_3V3 对逻辑地。记录实际读数供后续诊断 |
| `checks` | 单一 USB VBUS 来源、地线连续、极性正确、F2 断开、舵机插头拔除。逐项填写 `true` 或 `false` |

从控制器项目目录运行以下命令。用真实测量填入 JSON，再运行检查。量程和判定来源见 [T01 电压范围](../../../../shared/specs/t01_power_limits.json)。

```powershell
python tools/acceptance_evidence.py init-t01 tests/records/sample-01/t01-power.json
python tools/acceptance_evidence.py check-t01 tests/records/sample-01/t01-power.json
```

将 `t01-power.json` 与仪表照片或原始日志一起附到 `acceptance.json` 的 T01 尝试条目。工具检查已录入的值和布尔项，验收人根据现场证据填写通过或失败。失败时按原有归档流程保留原始记录，复测使用新文件名。

### T02/T03 串口采集

完成 T01、确认 PCA 实物 /OE 上拉并烧录 `crab-bench` 后，保持 F2 和十只舵机插头断开。关闭串口监视器，从控制器项目目录用实际端口运行：

```powershell
python tools/capture_pca_bench.py --port COM5 --confirm-f2-and-servos-disconnected --output tests/records/sample-01/t02-t03-serial.txt
```

工具按顺序记录空闲状态、初始化前后的 I²C 地址、初始化结果、16 路寄存器读回及最终禁用状态。初始化前允许同时出现 `0x40` 和 `0x70`，初始化后只接受 `0x40`。命令不会触发 `pulse`。文件已存在时使用新文件名，失败或超时的采集记录也保留。将日志附到 T02 和 T03 的证据记录，并补充相应的冷启动、复位、USB 重连以及逐通道 OE/PWM 示波器波形。

### T06 批量采集

烧录普通台架固件，断开 F2 和舵机，关闭占用端口的监视器。从探头正面量取物理距离，在 300、600、1000 mm 各采集一次。端口名用实际检测到的串口。示例：

```powershell
python tools/capture_sonar_t06.py --port COM5 --reference-mm 300 --output tests/records/sample-01/t06-300.json
```

每个文件保留左右各 10 个不同序号、距离、数据年龄和无效读数。每侧至少 9/10 个误差在 ±30 mm 内才通过距离项。遇丢包或开板复位导致序号不连续时保存部分结果并重测，使用新文件名。T06 同时需要示波器确认 MCU 侧 ECHO 逻辑，并独立验证遮挡或无回波时能检测超时。
