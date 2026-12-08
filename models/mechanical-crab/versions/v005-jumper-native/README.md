# Andy Crab 四足版

外部装配来自 [Jumper 转换资产](../../references/jumper-preview/README.md)。上壳、底壳、面窗、左右完整钳臂及四条腿统一应用 1.38 倍等比缩放与一次平移，保留供体预览姿态、三角面、材质和钳内衬。Andy Crab 的面窗双眼和机内电子件单独放置。

在 Blender 中加载 v003 的源场景，再运行 `source/build_native.py` 生成本版本的 BLEND 和 GLB。网页的爆炸终点定义在 `frontend/apps/crab-viewer/src/parts.js`。

R0.1 台架保留八路腿部 PWM 和两路夹钳 PWM。接线矩阵中的舵机端点仍使用原通道标识，网页的 GLB 高亮按左中腿 CH0–1、左后腿 CH2–3、右中腿 CH4–5、右后腿 CH6–7 汇总。关节分配和步态待机械与固件验证。

Blender 检查仍报告供体底盘、钳臂和若干接口的近共面重叠。此版本用于浏览器展示，装配坐标、电子件示意尺寸、紧固方式和实体干涉需另外评审。
