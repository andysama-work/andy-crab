# R0.1 台架固件与首轮调试

目标为 LILYGO T-Display-S3 标准非触屏版。板卡定义与 Arduino 平台版本对齐 [LILYGO 的 PlatformIO 配置](https://github.com/Xinyuan-LilyGO/T-Display-S3/blob/main/platformio.ini)。PCA 寄存器依据 [NXP 数据手册](https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf)。构建从 [GPIO/PWM 表](../../../../shared/specs/pin_map.csv) 生成头文件，修改引脚先改该文件。

## 开源硬件实现参考

首选参考为 [crab-robot 固件 4130217](https://github.com/triluongmh-byte/crab-robot/tree/4130217f04dc80e965533227c2d117b3f5690fc1/firmware)。已对照其 LILYGO/PCA9685 架构及 GPIO18/17 的 I²C 接法。上游固件为 GPL-3.0-or-later，八路舵机、电源接法和超声超时策略按上游自己的机械和电气配置定义。Andy Crab 的十路通道、独立舵机母线与 OE 互锁按本项目 [接线矩阵](../../../../shared/specs/wiring_matrix.csv)执行。

台架和联调环境直接依赖 [Adafruit BusIO 1.17.4](https://github.com/adafruit/Adafruit_BusIO/tree/1.17.4) 完成 PCA9685 的 I²C 寄存器和整帧收发，板载屏使用 TFT_eSPI 2.5.43，灯带发送使用 ESP32 SDK RMT。保留本机 16 路 FULL OFF 回读、十路动作帧校准和回波异常停机逻辑。`scan` 通过 Arduino Wire 报告总线地址和错误码。

```powershell
cd embedded/projects/crab-controller/firmware
pio run
```

## 首轮步骤

1. 先断开舵机电源 F2 和舵机插头。按 [接线矩阵](../../../../shared/specs/wiring_matrix.csv) 验证独立外部上拉，确认 PCA 模块的 /OE 在未接 MCU 时为高，再用示波器确认上电、复位和 USB 重新连接时无输出脉冲。
2. 烧录前确认只有一条 USB VBUS 供电路径。确认板型和串口后，在目标板使用 PlatformIO upload。串口监视器 115200，命令以换行结尾。
3. 发送 `scan` 记录 I²C 地址，再发送 `init` 和 `status`，检查 PCA ready、OE_N=1、active=0。PCA 地址为 0x40，I²C 100 kHz。初始化会关闭 All Call 并把 CH0–15 逐路设置为 FULL OFF。首次扫到额外地址时，确认其是否为初始化前的 All Call。填写 [T01–T03 实测记录](bench-results-r01.md)。
4. F2 保持断开，先运行 `frame-check`。OE 保持高位禁用，固件写入并读回十路不同的脉宽寄存器和六路预留关断位，再验证 16 路全部恢复关断。寄存器通过后再用示波器逐路执行 `pulse leg_l1 1500` 等命令。仅允许 GPIO 表给出的零件 ID，脉宽范围 1400–1600 µs。单次使能窗约 700 ms。波形、频率与定时先验收再通舵机。PCA 内部振荡器按标称值计算，实际脉宽需测量。
5. 仅在卸下连杆、能触及物理断电开关、台架已限流时接一只舵机。异常立即按硬件开关，再用 `stop` 解除 /OE 驱动并清空 PWM。程序窗口和 USB 断开检测属于台架辅助，物理开关和上拉须独立有效。
6. F2 断开，接入两只超声模块与电平转换后，用 `range l` / `range r` 读取最新测距和数据年龄。固件自动左右交替触发，每次触发至少间隔 60 ms。回波在 25 ms 内未完成、脉宽小于 100 µs 或触发前输入已为高时，本次读数置为无效。距离按 343 m/s 换算，验收记录环境温度。示波器复核两路 TRIG 间隔与 ECHO 波形，并按 T06 记录距离误差。
7. F2 断开，按矩阵接上 F3、移位器和灯带 DIN。首颗绿灯代表 PCA 就绪且舵机输出禁用，黄灯表示单路输出使能，红灯表示驱动异常。发送 `led test`，检查三轮追灯依次为红、绿、蓝，每轮从 DIN 到末端依次经过 30 颗。记录实际颗数、异常位置、色序和波形。`led off` 关闭状态灯，`led status` 恢复。[灯带规格](https://www.adafruit.com/product/1376) · [ESP-IDF RMT](https://docs.espressif.com/projects/esp-idf/en/v4.4.6/esp32s3/api-reference/peripherals/rmt.html)

步骤 3 和步骤 4 的寄存器读回也可用 [T02/T03 串口采集](bench-results-r01.md#t02t03-串口采集)连续记录。T06 的批量采集工具与记录方法见 [整机证据记录](bench-results-r01.md#t06-批量采集)。

## 电平转换板通电检查

保持 F2 和十只舵机插头断开，先单独验 U1、U2 转接板，使用[接线矩阵 W003–W007、W048–W062](../../../../shared/specs/wiring_matrix.csv) 的封装脚号。按原厂顶视图对准芯片 1 脚标记，将实际转接板丝印与芯片焊盘逐脚核对。

| 条件 | 量测与归档 |
| --- | --- |
| 断电，外围插头未接 | 检查相邻脚桥锡，量 U1 的 VCCB 23、24 脚互通及 GND 11–13 脚互通。确认 U2 的 2 脚为 GND、3 脚为右侧 ECHO 输入。核对每个下拉独立接入，尤其 U1 B4–B8 的五个 10 kΩ。 |
| 依次切换主控/F3 供电 | 分别以仅主控、仅 F3、两路均开三种状态记录 U1 VCCA、VCCB、U2 VCC 及 TRIG/DIN。观察未供电电源轨是否被抬高，查看复位或供电切换期间是否出现误触发脉冲。异常先切断 F3 并复查转接板、地线、DIR 和 /OE。 |
| 两路均开并接外围 | 对照左右两路 GPIO、TRIG 与 ECHO，保存 U2 输入与 MCU 端同一时基的波形。U2 输入峰值须在建议工作范围内，MCU 端须为 3.3 V 逻辑。再核对灯带 DIN 波形、首颗方向与色序。测距记录归入 T06，灯带记录归入 T07。 |

U1 `/OE` 固定为低，负责外围信号缓冲。PCA `/OE` 是独立的舵机输出禁止信号，按 W008、W050 验证。[TI U1 数据手册](https://www.ti.com/lit/ds/symlink/sn74lvc8t245.pdf) · [TI U2 封装顶视图](https://www.ti.com/lit/ds/symlink/sn74lvc2g17.pdf#page=3)

## 板载状态屏与开机自检

`crab-bench` 和 `crab-motion-integration` 使用标准非触屏板的 ST7789V。引脚取自 GPIO/PWM 表的 `LCD_*` 行，包含 GPIO15 电源使能和 GPIO38 背光。屏幕上电后先显示 `SELF CHECK`。固件完成 PCA 初始化及 LED 驱动初始化后，显示 `PCA READY`、`PCA FAULT` 或 `LED FAULT`。联调版还会显示 `STOP OPEN` 和 `SERVO POWER LOW`，对应开关反馈断开或舵机台架母线反馈不足。母线反馈仅用于有线台架，因此没有电池剩余电量读数。

屏幕显示最近一次空闲检查。为避免并行屏幕写入延迟 PWM 控制，软件处于舵机授权状态时暂停屏幕刷新，实时状态用串口和灯带查看。保持 F2 与舵机插头断开，在 T02 冷启动时观察屏幕并保存照片。断电后拔下 PCA，再重启核对 `PCA FAULT`。接回后用 `init` 验证恢复。联调版按 T13 原型中已有的信号隔离步骤核对开关和母线提示，同时保存实物 /OE 波形。[LILYGO 屏幕引脚](https://wiki.lilygo.cc/products/t-display-series/t-display-s3/)

## T07 满白负载记录

通过空载检查和追灯后，保持 **F2 断开**，确认 F3 可随时物理断电。仪表准备好后依次单独发送 `led load 10`、`led load 25`、`led load 50`、`led load 100`。每档最多 4 秒，结束后发送黑帧；记录当前档并确认无异常再升档。亮度百分比是数字 RGB 强度。

负载期间禁止启动舵机测试，直到黑帧完成发送。发送 `stop`、`led off` 或断开 USB 可请求取消。灯带会保持最后收到的颜色；遇复位、发送故障、异味或异常发热时，立即切断 F3，等待检查后再上电。

| 强度 | 入口最低 V | 末端最低 V | F3 峰值 A | 闪烁、压降或波形编号 |
| --- | ---: | ---: | ---: | --- |
| 10% | 待测 | 待测 | 待测 | — |
| 25% | 待测 | 待测 | 待测 | — |
| 50% | 待测 | 待测 | 待测 | — |
| 100% | 待测 | 待测 | 待测 | — |

物理断电开关目前无反馈 GPIO。重新送上舵机电源前，先发送 `stop`，并在 `status` 复核 OE_N=1、active=0。整机阶段再验证 T13 的硬件停机及人工重新授权。

## 校准记录

从 GPIO/PWM 表逐路填入零件 ID 和通道。先保存卸载时的测量，再保存装连杆后复核的允许值。未测量的通道保持禁用。

在 `embedded/projects/crab-controller` 目录为每台样机生成一份记录：

```powershell
python tools/servo_calibration.py init sample-01.json
python tools/servo_calibration.py check sample-01.json
```

填写样机号、操作员、舵机批号、反向标记以及 `unloaded`、`linked` 两组测量。脉宽用 µs，电流峰值用 mA，`evidence` 填波形或测量记录编号。检查器核对十路映射、必填字段和装连杆后的限位。记录格式校验通过后，仍需逐项审阅证据；台架诊断固件的脉宽命令限制仍为 1400–1600 µs。

录入真实 T04 数据并复核证据后，可以核验记录到目标板构建的转换：

```powershell
$env:CRAB_CALIBRATION_RECORD = (Resolve-Path .\sample-01.json).Path
pio run -d firmware -e crab-motion-dry-run
```

此环境只装入十路 `linked` 限位和反向标记。USB 串口会报告记录文件的 SHA-256、通道和限位，便于与验收记录逐一对照。OE 保持高阻输入并由外部上拉保持禁用，此环境没有接入 I²C 驱动。常规 `pio run -d firmware` 仍构建 `crab-bench`。

### 目标板动作核验

若要同时输入样机动作表，在同一 PowerShell 会话设置 `CRAB_ACTION_PROFILE` 为 JSON 文件的绝对路径，再构建 `crab-motion-dry-run`。动作表须与校准记录的 `sample_id` 一致。下例仅说明格式，目标和阈值由具体样机的试验记录确定。

```json
{
  "schema_version": 1,
  "sample_id": "sample-01",
  "echo_age_ms": 250,
  "obstacle_mm": 300,
  "slew_us_per_s": 500,
  "actions": {
    "neutral": [{
      "travel_ms": 500, "hold_ms": 100,
      "targets": {
        "leg_l1": 0, "leg_l2": 0, "leg_l3": 0, "leg_l4": 0,
        "leg_r1": 0, "leg_r2": 0, "leg_r3": 0, "leg_r4": 0,
        "claw_left": 0, "claw_right": 0
      }
    }]
  }
}
```

每帧填写全部十路，目标以 −1000 至 +1000 表示两侧校准行程，0 为中位。在设置两个输入文件路径后，可先运行主机时序校验：

```powershell
pio run -d firmware -e crab-motion-dry-run -t check-actions
```

该命令使用主机 `g++`（可用 `CRAB_HOST_CXX` 指定编译器）运行同一份 C++ 运动序列，在无故障输入下按联调固件的 20 ms 更新节拍验证每个动作连续十个周期。报错包含动作名、周期与帧号。通过时会列首周期和总用时，供联合负载与耐久流程估算。该检查验证的是脉宽指令能否在时限内到达目标，实际机构到位、总线延时和台架安全以实测为准。

目标板空跑保持 F2 断开。连接探头后用 `status` 观察 OE 与双侧回波有效位，再执行 `run neutral`。串口报告动作表 SHA-256，以 CH0–9 顺序定期打印计算的脉宽帧。用软面物体挡住一个探头，核对收到故障且需手动重新运行。用 `stop` 或断开 USB 检查中断。此构建使用真实回波与 OE 读值，供电和驱动就绪输入为模拟值，脉宽仅供核验。

| 零件 ID | 通道 | 样件批次 | 中位 µs | 最小 µs | 最大 µs | 反向 | 峰值 A | 装连杆复核与波形编号 |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| 待测 | 待测 | 待测 | — | — | — | — | — | 待测 |

故障现象、测点和复测编号见 [R0.1 台架故障排查](troubleshooting-r01.md)。

步态、夹爪动作、母线低压提示、状态灯与上电自检的实物验收记录在 [工程 TODO](../../../../TODO.md)。机载电池电量检测随电池方案评审。

运动限位模块 `firmware/src/motion.cpp` 可在主机离线验证。它接受一台样机的十路装配后校准值及两个回波时间戳，生成限幅后的脉宽帧；遇障、回波无效/过期、停机输入、供电或驱动异常都会撤销输出许可。清除条件后需重新授权。整机接入时，返回失败须立即禁用 OE；第一次授权前应确认已采用经过验收的启动姿态。台架构建的串口诊断仍为原来的单路模式，停机开关、电源和测距输入的整机联动尚待接线及实测。

`motion_sequence.cpp` 依次执行最多 16 个完整十路目标帧。每步设到位超时和保持时间。脉宽命令到达目标后开始计保持时间，实际舵机到位仍需现场测量。最后一帧必须为校准中位并至少保持一个 20 ms PWM 周期。遇障、输入失效或超时会清空输出帧并结束动作，恢复时须重新启动。主机的步态和夹爪目标是测试数据。实物动作参数需按 T04、T08、T09 复核后录入。

在 `embedded/projects/crab-controller` 下可运行主机回归检查：

```powershell
g++ -std=c++11 -Wall -Wextra -Werror -Ifirmware/src firmware/src/motion.cpp tests/motion_check.cpp -o "$env:TEMP/crab-motion-check.exe"
& "$env:TEMP/crab-motion-check.exe"
g++ -std=c++11 -Wall -Wextra -Werror -Ifirmware/src firmware/src/motion.cpp firmware/src/motion_sequence.cpp tests/motion_sequence_check.cpp -o "$env:TEMP/crab-sequence-check.exe"
& "$env:TEMP/crab-sequence-check.exe"
```
