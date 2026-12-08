# 硬件展示资产

`build_hardware.py` 生成可编辑的 Blender 场景、网页 GLB 和分器件预览图。GLB 的独立根节点通过 `hardware_id` 对应 Viewer 硬件详情。

蓝色 SG90 示意包含舵盘、安装耳、三色线束和 JR 插头。T-Display-S3 示意包含屏幕、USB-C、背面模块和排针区域。PCA9685 示意包含 16 路输出排针、I²C 端口和电源端子。还包含超声波、灯带、两块缓冲转接板、电容、电源和保险的展示资产。

建模依据外观参考。尺寸、焊盘和固定结构用于网页辨识，印刷和电气连接以实物、原理图及共享工程表为准。

Blender 渲染网格检查通过。独立贴装件之间保留了隐藏接触面，少数接触处有近重合顶点；各器件使用独立预览原点，整体库场景没有统一落地面。

- [TowerPro SG90 Analog](https://towerpro.com.tw/product/sg90-analog/)
- [LILYGO T-Display-S3](https://wiki.lilygo.cc/products/t-display-series/t-display-s3/)
- [Adafruit PCA9685 815](https://www.adafruit.com/product/815)

使用 Blender 5.3 可重新生成资源。

```powershell
blender -b --factory-startup --python-exit-code 1 -P build_hardware.py
```
