# Andy Crab 工程目录

本目录按标准工程方式拆分。新增内容请先按类型放入对应目录；前端和嵌入式项目采用“项目优先”的组织方式。

## 目录结构

```text
andy-crab/
├── models/                          # 3D 建模项目
│   └── mechanical-crab/
│       ├── references/              # 项目级参考图、尺寸、建模清单
│       ├── versions/                # 每个版本独立保存，旧版本不覆盖
│       │   ├── v001-initial/
│       │   │   ├── source/          # Blender 建模脚本
│       │   │   ├── exports/         # GLB/FBX/OBJ 等导出物
│       │   │   └── qa/              # 验证、截图、证据记录
│       │   └── v002-xxx/
│       ├── current/                 # 当前版本指针，不放完整副本
│       └── archive/                 # 重要里程碑快照
├── frontend/                        # 前端项目
│   ├── apps/                        # 可独立运行的前端应用
│   ├── packages/                    # 公共组件、SDK、工具库
│   └── experiments/                 # 原型和临时实验
├── embedded/                        # 嵌入式 / 硬件项目
│   ├── projects/                    # 按硬件项目划分
│   │   └── <project>/
│   │       ├── firmware/
│   │       ├── hardware/
│   │       ├── protocols/
│   │       ├── tools/
│   │       ├── tests/
│   │       └── docs/
│   ├── shared/                      # 多个项目共用资料
│   │   ├── protocols/
│   │   ├── components/
│   │   └── tools/
│   └── experiments/                 # 临时验证和原型
├── shared/                          # 跨方向共享资料
│   ├── docs/
│   ├── assets/
│   └── specs/
└── archive/                         # 无法归类的历史文件
```

## 3D 迭代约定

3D 建模每次修改都新建版本目录，不要覆盖旧版本：

```text
models/mechanical-crab/versions/v002-xxx/
├── source/
├── exports/
└── qa/
```

操作流程：

1. 从旧版本复制出新版本目录。
2. 在新版本中修改脚本、生成导出物、保存验证结果。
3. 更新 `models/mechanical-crab/current/CURRENT.md`，指向当前版本。
4. 重要里程碑可复制到 `models/mechanical-crab/archive/`。
5. `v001-initial/` 保持不动，方便回溯。

## 前端项目约定

新增前端应用时，在 `frontend/apps/` 下创建独立项目目录，例如：

```text
frontend/apps/crab-console/
frontend/apps/crab-viewer/
```

跨项目复用代码放在 `frontend/packages/`，临时原型放在 `frontend/experiments/`。

## 嵌入式项目约定

新增硬件项目时，在 `embedded/projects/` 下创建独立项目目录，例如：

```text
embedded/projects/crab-controller/
├── firmware/
├── hardware/
├── protocols/
├── tools/
├── tests/
└── docs/
```

多个项目共用的协议、模块和工具放在 `embedded/shared/`。

## 当前状态

当前 3D 模型版本：`v005-jumper-native`

当前版本指针：`models/mechanical-crab/current/CURRENT.md`

机械螃蟹交互式拆解手册：`frontend/apps/crab-viewer/`

R0.1 台架工程基线位于 `shared/specs/`。装配与接线以该目录的数据为准。

后续任务见 [工程 TODO](TODO.md)，台架诊断见 [固件调试文档](embedded/projects/crab-controller/docs/bench-bringup.md)和[故障排查手册](embedded/projects/crab-controller/docs/troubleshooting-r01.md)。

- [采购 BOM](shared/specs/bom.csv)
- [GPIO / PWM 分配](shared/specs/pin_map.csv)
- [接线矩阵](shared/specs/wiring_matrix.csv)
- [电源预算](shared/specs/power_budget.md)
- [装配与验收清单](shared/specs/assembly_checklist.md)

`v001-initial` 中已归档：

- `source/`：建模脚本
- `exports/`：`.blend`、`.glb` 和 `rebuild/` 导出结果
- `qa/`：验证参数、验证结果、截图和证据记录

项目级参考清单位于：

- `models/mechanical-crab/references/机械螃蟹建模清单.xlsx`
