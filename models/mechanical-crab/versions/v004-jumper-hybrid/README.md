# Andy Crab × Jumper

上壳、底盘、面窗和双钳来自 [Jumper 转换资产](../../references/jumper-preview/README.md)。上游授权及声明随转换资产保留。钳口垫片从外观装配中移除，避免适配姿态下出现悬空小件。表情双眼、八条腿、传感器及内部供电和控制件基于 Andy Crab v003。

修改前请在 Blender 中加载 v003 的可编辑场景，再运行 `source/build_hybrid.py`。脚本读取 Jumper GLB，按机身和前臂分别调整比例与位置，生成可编辑场景及网页 GLB。20 个原有零件 ID 继续用于接线和装配。另增 `chassis_base`，使底盘和上壳能够独立选中和展开。

此版本定义网页展示装配。外壳孔位、舵机传动、走线空间和实体干涉须通过机械设计及样件验证。
