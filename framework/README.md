# GrowthLab｜主根系的离线组合核心 0.1

这是手机研究仓中可直接导入的代码入口，不依赖实验结果文件、网络、模型或旧 CoreEcho。Node 24，无第三方依赖。先落地[组合 v2](../experiments/branch-composition-v2/README.md)支持的一个方向：以过去成功的做法为候选，保留重新选择的机会。不是照搬 v2 算法，不能继承其匹配率。

## 使用

在同目录的 ES 模块中调用。操作和反馈必须是可信、同步、无副作用的纯函数，只用安全整数。工具名和含义由调用方保持稳定。切勿传入真实外部执行器；核心会在示例上多次计算候选。

```js
import {createCore, restoreCore} from './core.mjs';
const tools={inc:x=>x+1, double:x=>2*x};
const me=createCore({id:'demo',skills:Object.keys(tools),maxDepth:3});
const task={goal:'twice-next',context:'room',budget:1};
const first=me.practice({...task,id:'a',input:5,examples:[[2,6],[3,8]]},tools,y=>y===12);
const later=restoreCore(me.snapshot());
const next=later.practice({...task,id:'b',input:7},tools,y=>y===16);
console.log(first.attempts,next.attempts,later.recall({skill:'inc',limit:2}));
```

首轮留下 5→6→12，恢复后无示例复用 7→8→16。`snapshot()` 返回字符串，需调用者保存；恢复只针对本核心产生的可信快照，不自动写盘或加载工具。恢复验收为序列化往返，不是断电测试。

## 一次实践留下什么

一个个体内，事件编号相同且请求相同返回原记录，不再次执行；同号不同内容拒绝。不同编号即使结果相同仍各留一次。实际尝试记录目标、情境、示例、输入、技能顺序、各步数值、来源经历编号、成败和实际开销。技能分支引用事件，不按使用次数复制经历。单项重复使用仍保留每一步。`recall` 返回副本，按新到旧限量检索。记录是操作痕迹，不是完整的自然语言经历；没有观察到的意图、感受或因果不补写。

选择顺序：同目标同情境的成功路径优先，然后单技能、旧路径追加一步、剩余短链。最近一次相同目标、情境、输入及示例下失败的做法暂排后，仍可用；不把一次失败推广给整条技能。相同路径一次请求只查一次。无匹配时不伪造失败经历，按 `stop` 区分成功、实践额度耗尽、候选穷尽和搜索上限。`checked` 是检查的不同路径数，`calls` 含示例计算；`budget` 只限实际反馈次数。回调抛错时本次请求不提交。

首验后发现预算为1时旧错误可反复挤占机会，无关扩展还会挡住单项。旧版回归例分别试了 inc 和 inc→inc；修订后改为 double 和 inc。只推迟上一次失败，连续多次失败仍可能循环。历史和快照随经历增长，尚未实现长期压缩；路径搜索最多4096条，技能至多16项，深度上限6，不等于内存或耗时上限。四种能力的自主调度、自然语言理解和情绪不在本次实现内。

## 离线验收

保留相邻 `../experiments/GC-ROOT-15/offline.mjs`（仅测试依赖）。SRC 指向本目录绝对路径，各在新的空目录执行下列命令，分别比对 check.txt、regression.txt，标准错误中守卫计数应为零。守卫是进程内检查，不是操作系统沙箱。

```sh
iso(){ env -i HOME="$PWD" USERPROFILE="$PWD" DSH_HOME="$PWD" TMPDIR="$PWD" TEMP="$PWD" TMP="$PWD" "$@"; }
iso /usr/local/bin/node "$SRC/check.mjs"
iso /usr/local/bin/node "$SRC/regression.mjs"
```
