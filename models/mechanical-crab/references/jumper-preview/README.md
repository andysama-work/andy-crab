# Jumper 网页转换预览

输入来自本机 `jumper-design` 的 `robots/jumper`，基于提交 `918d192857fcea1678c2a40b339501004a94d838`。转换前请保留来源仓库中的许可证与第三方资产声明。

`convert.py` 使用 URDF 关节和视觉网格坐标、`preview-pose.json` 的静态姿态及 URDF 材质色，将 41 个视觉零件导出成同一级的 GLB 网格节点。每个节点保留原始 link 名与 `part_id`，能在 Three.js 内独立选择和移动。+X 前方转到网页默认视角的 +Z，长度单位为米。网格从 430,232 面减至 126,815 面，GLB 约 9.15 MB。

从 Blender 后台重建时，运行 `blender -b --factory-startup --python-exit-code 1 -P convert.py -- <jumper-design>/robots/jumper`。

这是独立的 Jumper 外观参考。接入 Viewer 时，需要为 41 个节点单独定义目录分组和爆炸方向。现有 Andy Crab 的 20 个零件 ID 对应本项目的 BOM 和接线矩阵。
