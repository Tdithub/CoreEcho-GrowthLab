# GrowthLab｜主根系 0.8-E 成果利用候选版

## 取这一次的成果，或找同一结果的不同来路

- `c.result(id)` 按编号直取持久 `act` 记录的副本，含原输入、操作路径、中间值、输出、当时目标与预期。`c.fragment(id)` 直取 `trace` 片段的副本，含声明的引用和依赖。两者只查本个体，编号须为非空字符串，无对应类型的记录返回 `null`。均不重跑工具、不复制整份历史、不展开上游。
- `c.sameResult(10)` 按安全整数终值精确匹配，跨情境逐条返回持久 `act` 副本，从新到旧，创建时固定末端。原目标未达成也保留；示范、`practice`、临时操作和设想不混入。复用现有 `associate({output:10,ok:null})` 索引，查询可提前停止，结果多时仍可能扫描较多索引项。
- 比较不同过程可读各自的 `steps`、`path` 和 `context`。追问某次组合实际用到什么，从记录该组合的**片段**出发调用 `connections`，再按编号取回细节。操作本身不自动捕获输入来历；调用方实际用到哪些成果，须在组合片段中按实引用。相同数值不自动建边，也不证明语义或用法相同。

这里只提供读取手段，未指定何时采纳或执行，不改变 `assess`，不新增快照版本。见[同值异途验收](../docs/milestones/0.8-E.md)。

## 只重估明确依赖的部分

`refs` 仍只表示引用。`trace` 可另选 `needs`、`hold`、`release` 之一；每个所指编号都必须列入 `refs`。示例在一个新实例 `c` 上运行：

```js
c.trace({id:'tone',content:0x8e4895});
c.trace({id:'amount',content:'听说是一份'});
c.trace({id:'idea',content:'也许能按这个量重现',refs:['tone','amount'],needs:[['tone','amount']]});
c.trace({id:'late',content:'有人说用量不对'}); // 未指明对象，不改变判断
c.trace({id:'h',content:'暂缓采用用量说明',refs:['amount','late'],hold:'amount'});
c.assess('idea'); // {status:'unresolved',holds:[],routes:[]}
c.trace({id:'r',content:'撤回这次暂缓',refs:['h'],release:'h'});
c.assess('idea'); // {status:'available',holds:[],routes:[['tone','amount']]}
```

- `needs:[['x','y'],['z']]` 表示 x 与 y 同时可用，或 z 单独可用。非空组内不可重复，组与组不能仅调换成员顺序。暂缓和解除记录只能被引用，不能作为依赖。未声明依赖不推断语义。
- `hold` 只暂缓普通片段，不改写实操、示范或历史。`release` 指向一条仍有效的暂缓，不能替另一条解除。同号同内容重交不再执行。后续改变依据组合时另留片段，不覆盖旧片段。
- `assess(id)` 只读当前状态，适用于已进入时间线的普通片段、操作、实践与示范，不用于决定本身。`holds` 只列直接暂缓；`routes` 列仍齐全的直接依据组，即使目标自身被暂缓。无依赖时组列表为空。`available` 仅表示按所声明条件未被阻断，不代表真实、可靠、已掌握或应执行。`unresolved` 不等于失败。
- 依赖和决定由调用方提供，不自动判断更正是否属实。按需遍历依赖并按时间顺序重算，不改变原有建议或成败查询。首次使用这些可选字段才写版本 8，仍可恢复版本 1–7。见[阶段案例](../docs/milestones/0.8-C.md)。

## 从一个编号出发，按需追溯或查找引用者

`c.connections(id)` 沿片段的 `refs` 往前找；`c.connections(id,{direction:'down'})` 沿反向引用往后找。两者均返回含起点的只读迭代器，可逐条取用、暂停或提前停止。未知、临时或尚未摄取的编号不能作为起点。查询只认本个体时间线，创建时固定末端。

每个编号只返回一次 `{id,kind,refs}`。`kind` 为 `trace`、`ingest`、`outcome` 或 `practice`。无论方向，`refs` 都是该片段的直接上游副本；其余记录在此视图内为 `[]`。按距离逐层展开，同一节点的上游按引用顺序，下游按写入顺序。下游返回的节点也可能引用范围外的其他编号，不自动沿那些编号横向展开。

只查显式片段引用，不解析内容、推断因果或计算支持票数；不自动展开旧实践的 `basis`、技能来源或局部步骤。引用可以是反例。反向索引随时间线重建，不升级快照；存储随引用数增长，完整查询可遍历整个相连方向。见[验收与限制](../docs/milestones/0.8-B.md)。

## 不必先做一次操作，才能留下一段经历

在旧核心实例 `c` 上可以选择留下一个片段，也可以不记录。只在实际调用时写入，不自动唤起、分类或执行。见[阶段边界与迟到更正案例](../docs/milestones/0.8-A.md)。

```js
c.trace({id:'tone',content:0x8e4895});
c.trace({id:'maybe',content:'也许能画出这样的晚霞',aspects:['回想','设想'],refs:['tone']});
const notes=c.traces();
```

只要求个体内唯一的非空字符串 `id` 和 `content`（非空字符串或安全整数）。可选 `context` 是非空字符串。`aspects`、`refs` 是各自不重复的非空字符串数组，默认空。前者是调用方提供的自由描述，不是封闭类别；后者只指向本个体时间线上更早的片段、持久操作、实践或已摄取示范编号，不表示因果或独立佐证。不能引用未摄取、临时或未来的内容。未知来处不必猜。编号只在当前个体内解析。

同号同内容（含数组顺序）重交不重复记录，冲突拒绝。`traces()` 按记录顺序返回全部片段的副本，适合小规模核对；不是默认读取策略。片段只在原时间线留一份，另建编号索引，不进入旧 `associate`、成败证据、预期或推荐。首次写入片段后快照为版本 7，仍可读 1–6；不用新入口保持原版本规则。此处记录的是写入顺序，不自动推定事件的发生时间。暂不支持活动中的重入写入、局部步号引用、自动修订或内容真实性核验。

## 先有经历，后来才有目标

从[无判分实验](../practice/no-verdict/README.md)引入最小的精确经验复用。新入口 `act` 与原 `practice` 并存；后者仍需明确反馈。新入口只要求情境、输入、动作路径和唯一事件号。动作由调用方提供，核心不提前知道输出，也不把观察当作外部真值。

```js
const c=createCore({id:'demo',skills:['inc','double']});
const tools={inc:x=>x+1,double:x=>2*x};
const here={context:'A',input:5};
c.act({...here,id:'first',path:['double']},tools);
const [path]=c.suggest({...here,desired:10});
if(path)c.act({...here,id:'second',path,desired:10},tools);
```

`expect` 按同情境、同输入、同路径返回 unknown / known / conflict。known 仅表示历史中只有一种观察值，不保证今后正确。`act` 保存当时预期、实际操作与结果；different 是是否偏离预期，met 是是否符合可选目标，缺依据用 null，ok 始终为 null。`suggest` 只返回见过且没有矛盾的匹配做法；未见过的组合不猜。暂不自动消解冲突、合成新动作或迁移到陌生输入。

`experiences`、`associate({ok:null})` 可以查回这些经历，未判定的动作不自动进入成败票数、已掌握路径或技能评分。持久记录按同一时间线保存，快照版本6，旧快照可读；同号同请求不会重做。`temporary:true` 不写入且不保证重复请求幂等。工具须为同步无副作用的安全整数纯函数。见[调色实践](../practice/color-outcome/README.md)。

## 经验关联与按需展开

新接口都是显式、只读的。`practice` 不会因为查阅自动运行。经历只保存一次，索引在恢复时从原记录重建，不升级快照版本。

- `const it=c.associate({skills:['turn'],context:'A'})`：`it.next()` 逐条取得副本，随时可停、可继续。创建时固定末端，新记录用新查询。input、output、ok、goal、context 是精确条件，skills 只让相关技能优先，随后仍返回其他符合条件的点。与原 experiences 的技能硬筛不同。相同尝试命中多项只出现一次。能越过近期64项不代表每次都应全读；按需生成不保证少查索引，软排序最坏需两遍。
- `c.related({id,index},tools,input)`：给一条本个体成功尝试和一个观察输入，试算其输出，按输入输出索引逐个返回曾有相同示范或成功结果的目标与情境，同一分支只列一次。该入口不主动找只有失败且无示范的分支；可用 `associate({ok:false})` 从失败出发另找。没有精确匹配不等于没有联系。
- `c.review({id,index},tools,{goal,context})`：在一个指定分支复核已摄取观察、示例和实际成败。返回 `checks` 及 `unknown`（无材料）、`conflict`（有不符）或 `compatible`（未发现矛盾）。失败只要求不重现那次错误。检查项数不是独立证据数；即使只有失败也可能相容。当前假设确定性、同一工具语义和可靠反馈。复核会遍历该分支，不能将耗时等同于候选数量。

```js
const ref={id:'repeat',index:0}; // 来自已恢复个体的实际成功尝试
const scopes=c.related(ref,tools,25);
const first=scopes.next();
if(!first.done) console.log(c.review(ref,tools,first.value).status);
// 若仍有疑问可继续 scopes.next()；不在这里自动试用或改写。
```

[实跑与局限](../practice/skill-index/FRAMEWORK.md)。这里只提供查找手段，不指定何时回看、如何分配注意或永久采纳。旧接口的近期窗口、候选搜索预算和深度限制仍在。

## 借用、改动与分支复用

在 practice 的请求中传 `revise:true` 才启用新候选顺序。原有显式提示、同任务成功路径、可选局部推荐及单项技能仍在前。然后取同情境最近至多8条不同成功路径，依次尝试原做法和任意位置的一次插入、删除或替换。变体按长度及配置中的技能顺序排列。之后仍可走0.4的后接和普通搜索，受原搜索上限和实践预算限制。旧后接机制可能借用其他情境的成功路径；同情境限制指新增的改动来源，不是所有技能调用的边界。

`origin:'borrow'` 表示整条借用，`origin:'revise'` 表示改动，`source` 是原经历编号，`edit.kind` 和 `edit.at` 是操作和从0开始的位置。等价构造取首个来源，不把它当作原因已证实。改动后成功可按新任务名复用，不覆盖父经历。失败记录仍可查，不升级为成功做法。不强制局部修补，更没有让核心自行改写代码。

使用新选项并持久记录后快照版本为5，仍能读取1至4。恢复时核对改动、来源优先顺序和可达性，不是对不可信输入的安全认证。默认关闭以保持旧行为。见[框架实跑、反例与两份续接快照](../practice/skill-revise/FRAMEWORK.md)。

## 同一次经历，单项技能和配合各自留下什么

不设置等级、经验值或熟练度分数。每次实践仍只存一份过程；局部视图由路径中的实际位置生成。`c.local({path:['inc'],context:'A'})` 可查每一次使用，`c.local({path:['inc','double']})` 只查按顺序连续配合的记录。支持 goal、context 和分页，返回副本，含局部输入、中间结果、输出、反馈出处和当次整体结果。先按新尝试，再按靠后的使用位置返回。重复出现不等于多份独立证据。

`practice` 的反馈函数可继续返回布尔，也可接收 `(output,{path,steps})` 并返回 `{ok:false,parts:[{start:0,end:2,ok:true,source:'insert-check'}]}`。范围从0起，含起点不含终点。局部评价必须有来源；同一范围本版只接收一份。没有评价的部分保持 `null`，哪怕整件作品成功，也不自动给每一步记功。`overall` 指那次尝试的整体成败。局部反馈同时可供 onAttempt 查看，但不会额外增加全局证据票数。

复用是可选的：请求 `partHint:{id,index,start,end}` 只允许引用本个体明确成功的局部；也可 `useParts:true` 让同情境中各连续片段按最近一次明确评价推荐，成功加入、失败暂从推荐中移除，原记录不删。先看显式引用、同任务成功路径，再看局部推荐，仍受当前示例和其他筛选限制。推荐不区分同一情境下的不同目标，可能误用，默认关闭。它是人工起步策略，不是已经学会了如何迁移。`partRef` 可追溯原尝试和范围。写入局部功能时快照升级到版本4，旧版快照可读，不能用旧程序读新版。

见[印章实践与反例](../practice/pixel-stamps/PARTS.md)。

## 在不同枝干下找回同一次经历

每个个体有自己的经验网。摄取的同源示范只出现一次；实践每一次实际尝试单列，包括最终成功之前的失败。一个尝试同时使用两项技能，会从两个入口找到同一个点。索引只存引用，读取得到副本。未摄取的观察和临时实践不进入长期经验网。

`experiences({skills:['flip','turn'],context:'A',limit:8,offset:0})` 按入网顺序从新到旧返回；skills 内取并集，其他条件取交集。可按 goal、context、id、示范来源 source 或派生做法的 parentId 过滤。空查询从全局最近点开始，最多一页64个，可翻页。实践点用 id 和从0开始的 index 定位；path、steps、ok、basis 分别保留操作、过程、反馈与当时查阅的摘要引用。basis 不代表已证明因果，观察的 ok 只表示给定的正例。链接不增加证据票数。跨查询分页期间有新写入时，应在同一快照上读取。

在 practice 请求中显式传 `hint:{id,index}` 可先试本个体过去的一次成功路径。引用是个体内的局部编号，不要跨个体传递。不存在或失败的引用报错。旧结果不进入新情境的证据；新示例、历史排序和本次反馈仍然有效。失败记录可以找回，但不会作为成功路径直接复用。新记录若使用了 hint，会写出快照版本3；无 hint 的旧实践仍保持版本2格式。恢复后由原时间线重建索引。尚未实现自主发现语义关系、自动挑选经验点或从后续失败改写旧知识。

[迁移对照](../practice/pixel-stamps/transfer.mjs) 从同一 studio 快照恢复，查询五次印章实践及四条示范。给新任务一次机会，不追加示范。研究者分别不指定、指定 A 最近成功（帆船）、指定 B 最近成功（靴子）。同一钩形的转置只有 A 做对；镜像只有不指定时做对。两任务在行动前可见内容相同，所以不能要求选择器凭空判断目标。派生成功和失败均可按 parentId 查回；新情境只新增本次结果。参见[六次逐项记录](../practice/pixel-stamps/transfer.txt)。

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

新版恢复可导入0.1快照；不要用旧版读取新版快照。按摄取和实践先后重建索引并检查来源，不能防止恶意伪造。观察内容、是否摄取、何时实践仍由调用方提供。当前候选版未进行电脑复验、真实作品验收或模型接入。

## 一次实践留下什么

一个个体内，事件编号相同且请求相同返回原记录，不再次执行；同号不同内容拒绝。不同编号即使结果相同仍各留一次。实际尝试记录目标、情境、示例、输入、技能顺序、各步数值、来源经历编号、成败和实际开销。技能分支引用事件，不按使用次数复制经历。单项重复使用仍保留每一步。`recall` 返回副本，按新到旧限量检索。记录是操作痕迹，不是完整的自然语言经历；没有观察到的意图、感受或因果不补写。

选择顺序：同目标同情境的成功路径优先，然后单技能、旧路径追加一步、剩余短链。最近一次相同目标、情境、输入及示例下失败的做法暂排后，仍可用；不把一次失败推广给整条技能。相同路径一次请求只查一次。无匹配时不伪造失败经历，按 `stop` 区分成功、实践额度耗尽、候选穷尽和搜索上限。`checked` 是检查的不同路径数，`calls` 含示例计算；`budget` 只限实际反馈次数。回调抛错时本次请求不提交。

首验后发现预算为1时旧错误可反复挤占机会，无关扩展还会挡住单项。旧版回归例分别试了 inc 和 inc→inc；修订后改为 double 和 inc。只推迟上一次失败，连续多次失败仍可能循环。历史和快照随经历增长，尚未实现长期压缩；路径搜索最多4096条，技能至多16项，深度上限6，不等于内存或耗时上限。四种能力的自主调度、自然语言理解和情绪不在本次实现内。

## 离线验收

保留相邻 `../experiments/GC-ROOT-15/offline.mjs` 和 `../practice/color-outcome/results.json`（仅测试依赖）。SRC 指向本目录绝对路径，各在新的空目录执行下列命令，分别比对同名 txt，标准错误中守卫计数应为零。守卫是进程内检查，不是操作系统沙箱。

```sh
iso(){ env -i HOME="$PWD" USERPROFILE="$PWD" DSH_HOME="$PWD" TMPDIR="$PWD" TEMP="$PWD" TMP="$PWD" "$@"; }
iso /usr/local/bin/node "$SRC/check.mjs"
iso /usr/local/bin/node "$SRC/regression.mjs"
iso /usr/local/bin/node "$SRC/knowledge-check.mjs"
iso /usr/local/bin/node "$SRC/history-check.mjs"
iso /usr/local/bin/node "$SRC/live-check.mjs"
iso /usr/local/bin/node "$SRC/net-check.mjs"
iso /usr/local/bin/node "$SRC/local-check.mjs"
iso /usr/local/bin/node "$SRC/revise-check.mjs"
iso /usr/local/bin/node "$SRC/associate-check.mjs"
iso /usr/local/bin/node "$SRC/outcome-check.mjs"
iso /usr/local/bin/node "$SRC/trace-check.mjs"
iso /usr/local/bin/node "$SRC/connections-check.mjs"
iso /usr/local/bin/node "$SRC/reassessment-check.mjs"
iso /usr/local/bin/node "$SRC/result-check.mjs"
```
