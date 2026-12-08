# Mechanical Crab v001-initial

这是初始版本的只读归档。不要直接修改本目录中的脚本或参数；后续迭代请复制为新的 `vXXX-name/` 目录。

```powershell
Copy-Item -Recurse . ../v002-change-name
```

目录中：

- `source/`：建模脚本
- `exports/`：`.blend`、`.glb` 和其他导出结果
- `qa/`：验证参数、验证结果、截图和证据

项目级参考资料位于：

- `../../references/`

版本完成后：

- 导出物放入本版本 `exports/`
- 验证和截图放入本版本 `qa/`
- 更新 `../../current/CURRENT.md`，指向当前版本
- 重要里程碑同时复制到 `../../archive/`
