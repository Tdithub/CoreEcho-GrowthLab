# GrowthLab · GC-S01 可迁移实验包

2026-12-25 · 单独原型，不是正式 CoreEcho 或公司工作区的副本。目标是先证明合成经历能分开记录、换进程恢复，再做学习。没有下载、模型、定时器、外部工具调用和账号。建议 Node 24，无需 npm install。

## 如何验证（Windows PowerShell）

将压缩包解到一个新目录。在含本说明的目录打开 PowerShell。不要覆盖已有实验目录。下面创建两个全新临时目录，每次重跑都重新创建。只使用本包生成的合成快照。

```powershell
$a = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$b = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
node ./scripts/gc-s01-check.mjs seed $a.FullName
if ($LASTEXITCODE -ne 0) { throw 'seed failed' }
Copy-Item (Join-Path $a.FullName 'alpha.json') $b.FullName
node ./scripts/gc-s01-check.mjs verify $b.FullName
if ($LASTEXITCODE -ne 0) { throw 'verify failed' }
```

若要检验代码迁移，把本包另解到不同的空文件夹，在第二个目录执行最后两行。跨设备迁移只需此包、可用的 Node 与生成的 alpha.json；在目标机创建新临时目录并放入快照，执行 verify。两步均应显示 `events=6 guardHits=0 homes=clean`。若目录非空导致 seed 拒绝，换新空目录；若校验失败，保留旧件并从来源重新复制，不手动重算校验值。测试不会删除或覆盖已有快照，目录由操作者管理。

## 实验边界

- `sandbox/state.mjs`：不可变合成事件记录。每个个体独立；一个事件包含四灯观察、预测、意愿、机会、许可、实际动作及其结果。无行动只能配未知结果，已有动作也允许暂时没有反馈。相同事件重放不重复计入，同 ID 的不同内容会报冲突。最多 256 条。此版不接收迟到补写，不执行动作，不计算策略或熟练度。
- `sandbox/snapshot.mjs`：快照含版本、个体和事件；恢复校验格式与归属，返回新状态，不覆盖原状态。摘要用于发现意外损坏，不证明文件来源；只接收自己生成的可信合成样例。
- `scripts/gc-s01-check.mjs`：演示固定样例，不是通用导入工具。守卫在加载实验模块前阻止列出的常用 Node 网络、监听与子进程入口，内部记录拦截次数。切换临时 HOME 和 cwd，核对内外两层无残留文件。这是受控实验自检，不是操作系统安全沙盒；不要放入不可信脚本或真实数据。
- 本包不包含旧核心摘录。原实验的 `renderTurnAffectHint` 是简化提示，缺心境参数、原文案及 180 字处理，不等价于 `affectPromptLine`；公司机的来源清单仍须在原件上订正。

## 研究材料

- [GC-BASE-001：旧核心静态盘点](docs/research/GC-BASE-001.md)
- [GC-BASE-002：四盏灯学习实验草案](docs/research/GC-BASE-002.md)

本次只验证记录和恢复，不代表草案中的八世界学习实验已经运行。迁入已有仓库时不要直接覆盖根说明；审查目录与文件冲突后再合并。包内 SHA256SUMS 列出除清单自身以外的文件。
