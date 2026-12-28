# GrowthLab｜主根系 0.3 手机候选版

## 同一次实践内使用反馈（0.3 新增）

依据[实时反馈原则](../docs/decisions/0007-flexible-feedback.md)。调用 `practice(req,tools,feedback,{onAttempt})` 时，在每次获得布尔反馈后、下一次选择前，回调收到 `{id,goal,context,input,index,attempt}`。`index` 从0起，`attempt` 是含技能顺序、中间值、来源和成败的副本。同步返回：

- `undefined`：不干预。省略回调时与旧版一致。
- `'avoid-output'`：本次失败后把预测出相同结果的其他做法暂放到最后，不永久否决。若只剩这些仍可尝试。不同路径可能有相同输出，避让只适合本次以结果判分的条件。预测也有调用开销，算入 calls。
- `'stop'`：失败后结束本次尝试，已成功则仍按成功结束。不是可恢复的中途暂停。

回调不能重入写操作；实时信息只在本次调用内通过回调传递，长期索引仍在整次完成后一次写入，不重复计证。请求 `temporary:true` 时可使用即时信息，但结果仅返回，不写历史和快照，也不缓存同号临时请求。异常时不提交本次经历。这里的选择由外部调用方给出，核心没有自主发明避让策略。快照仍用版本2，旧版不解释新增决策。见[跨实践续接](../practice/pixel-stamps/CONTINUE.md)。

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

## 从旁观到实践（0.2 新增）

```js
const agent=createCore({id:'student',skills:['inc','double']});
for(const [id,input,output] of [['a',2,6],['b',3,8]]){
  agent.observe({...task,id,source:id,input,output});
  agent.ingest(id);
}
const trial=agent.practice({...task,id:'c',input:5,memoryLimit:8},tools,y=>y===12);
console.log(trial.attempts, agent.evidence({...task,limit:8}));
```

`observe` 暂存正向示范，`ingest` 才接入当前证据。source 是调用方指明的原始事件号，不是人名；同源重述只接入一次，同源冲突拒绝覆盖。按目标和情境分开组织，再按输入、输出、成败聚合，保留各次引用。每次实践的成败自动进入同一索引，失败只排后与这次失败输出相符的解释，不反推正确答案。示范为给定的正例，不代表反馈可靠性已学会。

`memoryLimit` 默认0保留旧行为，显式设1至64时优先试符合所取证据的路径。请求中明确给出的示例是硬条件，历史只是排序依据。互斥的正例或同一输出有相反结果时，相关项标为 conflict，不作为优先依据，即使反例不在当前页面。`basis` 记录所查摘要最近的引用，并非因果归功。`evidence` 展示每条摘要的全部 refs。活动摘要有上限，原始历史、分支索引及引用仍随实践增长；未实现任意旧摘要的重新激活。旧技能仍可跨情境尝试延伸，证据过滤仅限本情境。

新版恢复可导入0.1快照，写出版本2；不要用0.1读取新版快照。按摄取和实践先后重建索引并检查来源，不能防止恶意伪造。观察内容、是否摄取、何时实践仍由调用方提供。未进行电脑复验、真实作品验收或模型接入。

## 一次实践留下什么

一个个体内，事件编号相同且请求相同返回原记录，不再次执行；同号不同内容拒绝。不同编号即使结果相同仍各留一次。实际尝试记录目标、情境、示例、输入、技能顺序、各步数值、来源经历编号、成败和实际开销。技能分支引用事件，不按使用次数复制经历。单项重复使用仍保留每一步。`recall` 返回副本，按新到旧限量检索。记录是操作痕迹，不是完整的自然语言经历；没有观察到的意图、感受或因果不补写。

选择顺序：同目标同情境的成功路径优先，然后单技能、旧路径追加一步、剩余短链。最近一次相同目标、情境、输入及示例下失败的做法暂排后，仍可用；不把一次失败推广给整条技能。相同路径一次请求只查一次。无匹配时不伪造失败经历，按 `stop` 区分成功、实践额度耗尽、候选穷尽和搜索上限。`checked` 是检查的不同路径数，`calls` 含示例计算；`budget` 只限实际反馈次数。回调抛错时本次请求不提交。

首验后发现预算为1时旧错误可反复挤占机会，无关扩展还会挡住单项。旧版回归例分别试了 inc 和 inc→inc；修订后改为 double 和 inc。只推迟上一次失败，连续多次失败仍可能循环。历史和快照随经历增长，尚未实现长期压缩；路径搜索最多4096条，技能至多16项，深度上限6，不等于内存或耗时上限。四种能力的自主调度、自然语言理解和情绪不在本次实现内。

## 离线验收

保留相邻 `../experiments/GC-ROOT-15/offline.mjs`（仅测试依赖）。SRC 指向本目录绝对路径，各在新的空目录执行下列命令，分别比对同名 txt，标准错误中守卫计数应为零。守卫是进程内检查，不是操作系统沙箱。

```sh
iso(){ env -i HOME="$PWD" USERPROFILE="$PWD" DSH_HOME="$PWD" TMPDIR="$PWD" TEMP="$PWD" TMP="$PWD" "$@"; }
iso /usr/local/bin/node "$SRC/check.mjs"
iso /usr/local/bin/node "$SRC/regression.mjs"
iso /usr/local/bin/node "$SRC/knowledge-check.mjs"
iso /usr/local/bin/node "$SRC/history-check.mjs"
iso /usr/local/bin/node "$SRC/live-check.mjs"
```
