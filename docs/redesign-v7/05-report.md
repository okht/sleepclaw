# 睡眠报告

用户选几晚（一晚也行），AI 根据这几晚写一份报告。app 里一列往下读，也能导出成 A4 的 PDF 或 Markdown。

核心分工：**数字全部由领域层算好（确定、有测试），AI 只挑重点和写字，不算数。** 没连 AI 或 AI 出错时，照样出一份只有数字、图和明细的报告。

页面：[以前](screens/V76-D1-Past.png)、[选几晚](screens/V76-R1-Select.png)、[写报告中](screens/V76-R2-Writing.png)、[报告（几晚）](screens/V76-R3-Report.png)、[报告（一晚）](screens/V76-R4-ReportOne.png)、[没有 AI 结论](screens/V76-R5-ReportLocal.png)、[导出以后](screens/V76-R6-Exported.png)、[导出没存上](screens/V76-R7-SaveFail.png)、[A4 PDF](screens/V74-P1-PDF.png)、[规范板](screens/V74-00-Report.png)。

## 1. 怎么出

1. 「以前」右上角报告图标 → 选几晚；点「以前」最上面的总览也一样（v7.5）。从「这一晚」菜单点「出报告」进来时，先勾上那一晚。
2. 选几晚：快捷选择「最近 7 晚」（默认）、「最近 30 晚」、「这个月」，也能一晚一晚勾；底部写已选几晚，主按钮「✦ 出报告」。
3. 连了 AI → 写报告中：领域层先算好数字，再交给 AI；页面上封面的条纹一晚一晚画出来，下面一行「正在看 12月10日 周四晚」，最后「正在写」；× 取消回到选几晚，勾选还在，什么都不存。
4. 没连 AI → 直接出数字版。
5. 报告存在「以前」的「报告」一组（总览下面），一份一行：封面缩略图、日期范围、「7 晚，12月14日写」。更多菜单里能删除（6 秒内能撤销，同删除一晚）。

## 2. 报告里有什么

### 选几晚

| 顺序 | 部分 | 写什么 | 谁写的 | 什么时候出现 |
| --- | --- | --- | --- | --- |
| 1 | 封面 | 深色卡片：「睡眠报告」、日期范围（t-page）、「7 晚」；选中的晚上按 22:00 – 08:00 排成条纹，一晚一行，左边写周几 | 记录 | 总有 |
| 2 | 结论 | 一句话（t-page，带 ✦），下面一行关键数字 | ✦ AI | 连了 AI |
| 3 | 三件事 | 1 到 3 个发现：标题（lt-card-title）、一两句带数字的说明、能画的配一个两条横条的对比图 | ✦ AI 选和写，数字来自比较 | 连了 AI |
| 4 | 这几晚 | 每晚一行作息条，右边睡着多久；平均上床、平均起床两条虚线；你说的原因标在图上（车声）；阶段色图例 | 记录 | 2 晚以上 |
| 5 | 平均下来 | 睡着、深睡、上床、起床、醒着、入睡用了，两列；每个后面和前一段比，▲ 红 ▼ 绿 | 记录 | 总有；前一段有记录才有三角 |
| 6 | 醒来感觉 | 横轴睡了多久，竖轴四种感觉，一晚一个点，旁边写日期；只有你说的那晚是空心蓝点 | 记录和你说的 | 3 晚以上 |
| 7 | 试过的建议 | 建议、哪晚试的、第二天的感觉、回访说有没有用 | 你说的 | 有试过的建议 |
| 8 | 接下来 | 最多 3 条（lt-card-title），能今晚做的带加号（放进今晚试试） | ✦ AI | 连了 AI |
| 9 | 每晚明细 | 一晚一行：日期、上床、起床、睡着、醒着、醒来（蓝字） | 记录和你说的 | 总有 |
| 10 | 记录 | 来源、缺口（哪晚只有在床时间、哪晚只有你说的）、和哪一段比、谁写的、几点写的 | 领域层 | 总有 |
| 11 | 问点什么 | 就这份报告追问 | AI | 连了 AI |

### 只选一晚

封面换成这一晚的睡眠图（深色版，四行阶段，标出你说的原因），日期行写时间段。结论和三件事只讲这一晚。中间换成：

| 部分 | 写什么 |
| --- | --- |
| 作息 | 在床、睡着、醒着、入睡用了、夜里醒来几次、最长一次，两列 |
| 阶段 | 一条 100% 横条（深睡、核心、REM），下面三个数和百分比 |
| 身体 | 心率曲线（标出最高点，醒着的那段浅铜色底），下面心率（平均和最低）、HRV、呼吸、血氧 |
| 和平时比 | 表格：上床、睡着、深睡、醒着；这一晚、前 7 晚、变化 |
| 你说的 | 一行一项，蓝字，带笔图标能改；改过的写「原来是很累」 |
| 接下来 | 一条建议，带加号 |

没有这几晚、醒来感觉、每晚明细。

### 没有 AI 结论

没有结论、三件事和接下来，其他都在。封面下面一行文字按钮：没连 AI 时「✦ 连上 AI，写出结论」（去设置，连上回来自动补）；AI 出错时「这次没写出结论」加刷新（只补结论，数字不重算）。

### 报告过期

出完报告后，报告里任何一晚的记录、你说的或删除状态变了，报告上方一行「有 1 晚改过」加刷新（重写）。重写生成新的一份，旧的不改（和 `CONTEXT.md` 的 Report revision 一致）。

## 3. 每个数怎么算

全部在领域层（建议新文件 `pi-app/src/domain/sleep-report.ts`），纯函数，用 [fixtures/nights-synthetic.json](fixtures/nights-synthetic.json) 的 `expected` 做测试。

### 一晚

| 名字 | 字段 | 算法 |
| --- | --- | --- |
| 在床 | `inBed` | 选中这段的开始到结束（分钟） |
| 睡着 | `asleep` | 核心、深睡、REM 时长之和；重叠区间取并集，不重复相加 |
| 醒着 | `awake` | 所有醒着段之和，含入睡用的时间和最后起床前那段 |
| 入睡用了 | `onset` | 开头第一段醒着；第一段不是醒着就是 0 |
| 夜里醒着 | `waso` | 入睡以后、最后醒来以前的醒着之和（最后起床前那段不算） |
| 夜里醒来 | `awakenings` | 入睡以后、最后醒来以前的醒着段数 |
| 最长一次 | `longestAwake` | 上面这些段里最长的 |
| 深睡、核心、REM | `deep` `core` `rem` | 各阶段之和 |
| 上床、起床 | `bedMin18` `wakeMin18` | 距那晚 18:00 的分钟数（跨午夜也能比较和平均），显示时换回 HH:mm |
| 心率、HRV、呼吸、血氧 | `heartRateAvg` `heartRateMin` `hrvMs` `respiratoryRate` `oxygenSaturation` | 这一段（在床开始到结束，含两端）里的样本平均，四舍五入；心率另给最低值；没有样本就不出现 |

没有阶段、只有在床时间的晚上：只有在床、上床、起床，图上画虚线框。只有你说的晚上：所有数都空着，你说的睡了多久保留原话（「大概 6 小时」），不换算成分钟（`CONTEXT.md`：Recollection 不当测量值）。

### 几晚

- **平均**：睡着、深睡、醒着、入睡用了、夜里醒着只用有阶段的晚上；上床、起床用有时间的晚上（含只有在床时间的）。分母不同是对的，记录一节写清「有记录的 5 晚」。
- **前一段**：选中范围之前、同样天数的那几天。一晚的报告用前 7 晚。前一段一晚有阶段的记录都没有时，不比。
- **取整**：每个平均先四舍五入到整分钟，变化用取整以后的数相减，保证页面上的数对得上（例：前 7 晚平均 407.5 分 → 408，这一晚 420，变化 +12）。
- **显示**：60 分钟以上写「6 小时 52 分」；整小时写「7 小时」；不到 1 小时写「20 分钟」。
- **比较**（给 AI 挑的候选，`comparisons`）：
  - 早晚分组：有阶段的晚上 4 晚以上时，按上床时间的中位数分两组，中位数那晚算早睡组，比较两组平均睡着。
  - 原因分组：你说的每个原因（睡前情况、醒来原因），在有阶段的晚上里出现 2 晚以上、也不出现 2 晚以上，就比较两组的夜里醒着、入睡用了、睡着。
  - 建议：每条试过的建议，列出试的晚上、第二天的感觉、回访结果。
  - 前一段：平均下来的变化。
  - 一晚分段（只在一晚的报告）：最长一次夜里醒来有 10 分钟以上时，用它开始的时间把这一晚分成前后两段，比较两段的深睡（`longest_awake_split_deep`，`clock` 是分段的时间）。12月12日：两点以前 70 分钟，两点以后 10 分钟。
- **醒来感觉的点**：有阶段的晚上（睡着, 感觉）；只有你说的晚上用空心点，横坐标不画在刻度上，放在最左。

### fixtures 里的标准答案

12月7日至13日、7 晚（`expected["report_2026-12-07_2026-12-13"]`）：

| 项 | 这 7 晚 | 前 7 晚 | 变化 |
| --- | --- | --- | --- |
| 睡着 | 412（6 小时 52 分，5 晚） | 384（6 小时 24 分） | +28 |
| 深睡 | 75 | 68 | +7 |
| 醒着 | 20 | 22 | -2 |
| 入睡用了 | 9 | 13 | -4 |
| 上床 | 23:40（6 晚） | 00:43 | -63 |
| 起床 | 06:54 | 07:29 | -35 |

早晚分组：中位数 23:30，早睡 3 晚平均睡 429（7 小时 9 分），晚睡 2 晚 388（6 小时 28 分）。原因「外面吵」：2 晚夜里醒着平均 16 分钟，其他 3 晚 6 分钟。

12月12日一晚（`expected["report_2026-12-12"]`）：和 12月5日至11日比，睡着 +12、深睡 +19、醒着 +9、上床 -67。

## 4. AI 的输入和输出

### 输入：ReportFacts

```ts
type Feeling = 'very_tired' | 'a_bit_tired' | 'okay' | 'refreshed';   // 很累、有点累、还行、精神

interface NightRow {
  id: string;                 // 那晚开始的日期，2026-12-12
  label: string;              // 12月12日 周六晚
  kind: 'stages' | 'inBedOnly' | 'saidOnly' | 'none';
  source?: string;            // Apple Watch
  bed?: string; wake?: string;            // HH:mm
  bedMin18?: number; wakeMin18?: number;
  inBed?: number; asleep?: number; awake?: number; onset?: number; waso?: number;
  awakenings?: number; longestAwake?: number; deep?: number; core?: number; rem?: number;
  heartRateAvg?: number; heartRateMin?: number; hrvMs?: number; respiratoryRate?: number; oxygenSaturation?: number;
  feeling?: Feeling;
  said: Array<{ topic: string; text: string }>;   // 用户原话
  recalledSleep?: string;     // 「大概 6 小时」，原话
  tried?: { action: string; checkin?: 'helped' | 'unhelpful' | 'later' };
  stages?: Array<{ stage: 'awake' | 'core' | 'deep' | 'rem'; start: string; end: string }>;   // 只在一晚的报告里给
  heartRate?: Array<{ time: string; bpm: number }>;                                          // 只在一晚的报告里给
}

interface Averages {
  asleep?: number; deep?: number; awake?: number; onset?: number; waso?: number;
  bedMin18?: number; wakeMin18?: number;
  nightsWithStages: number; nightsWithTimes: number;
}

interface Comparison {
  id: string;                 // bedtime_split、factor_外面吵_waso、longest_awake_split_deep……
  kind: 'bedtimeSplit' | 'factor' | 'split' | 'tried' | 'previous';
  metric: 'asleep' | 'waso' | 'onset' | 'awake' | 'deep';
  groups: Array<{ label: string; nights: string[]; value: number }>;   // value 是分钟
  clock?: string;             // 早晚分组的中位数上床时间、一晚分段的那个时间点
}

interface ReportFacts {
  language: 'zh' | 'en';
  range: { first: string; last: string; nights: number };
  nights: NightRow[];
  averages: Averages;
  previous?: { first: string; last: string; averages: Averages };
  delta?: Partial<Record<'asleep' | 'deep' | 'awake' | 'onset' | 'bed' | 'wake', number>>;
  comparisons: Comparison[];
  coverage: { sources: string[]; stageNights: string[]; inBedOnly: string[]; saidOnly: string[]; none: string[] };
}
```

对比横条的两组标签由领域层写好：早晚分组「早睡的 3 晚」「晚睡的 2 晚」；原因分组用用户的答案「外面吵的 2 晚」「其他 3 晚」；一晚分段「两点以前」「两点以后」（整点写成中文的几点，不是整点写 02:20）。

### 输出：ReportWriting

```ts
interface ReportWriting {
  headline: string;            // 不超过 32 个字符（按 JS 的 length 算，空格和数字也算）
  subline: string;             // 不超过 40，带 1 到 2 个数字
  findings: Array<{            // 1 到 3 条；少于 3 晚时只能讲具体某晚，不写规律
    title: string;             // 不超过 24
    text: string;              // 不超过 80
    comparison?: string;       // 引用 Comparison.id，页面画两条对比横条
    focus?: { start: string; end: string };   // 只用在一晚的报告：在作息条上标出这一段（必须是一段醒着）
  }>;
  next: Array<{                // 0 到 3 条
    title: string;             // 不超过 24，具体到今晚能做
    reason?: string;           // 不超过 30
    tryTonight: boolean;       // 能放进今晚试试
  }>;
}
```

一晚的报告用同一个结构，`findings` 只讲那一晚，`next` 最多 1 条。

### 校验（不通过就带着错误让 AI 重写一次，再不通过出数字版）

1. JSON 结构合法，长度不超；`comparison` 引用的 id 存在；`focus` 是这一晚的一段醒着。
2. 每段文字里的数字都要能在 ReportFacts 里找到。按这个顺序认出来，认过的从文字里去掉：
   - 时间点 `\d{1,2}:\d{2}`：要是某晚的上床或起床、平均或前一段的上床起床、比较里的 `clock`、心率样本的时间。
   - 时长 `(\d+) 小时 (\d+) 分`、`(\d+) 小时`、`(\d+) 分钟?`（英文 `h`、`min`）：换成分钟，要是任何一晚的分钟数、平均、前一段、变化的绝对值、比较的 value。
   - 日期 `(\d{1,2})日`（英文 `Dec 12` 这类）：要是选中的晚上或前一段里的某一天。
   - 晚数 `(\d+) 晚`（英文 `nights`）：要是选中的晚数、前一段的晚数、比较里每组的晚数、有记录的晚数。
   - 剩下的数：要是 ReportFacts 里出现过的任何一个数（夜里醒来次数、心率等）。
3. 少于 3 晚时，领域层不算跨晚的比较（早晚分组、原因分组），AI 拿不到，也就引用不了；一晚的报告只有一晚分段和前一段。
4. 不出现分数、等级、诊断名称（失眠症、睡眠呼吸暂停等）和「仅供参考」之类的免责。

这套校验只保证数字是从数据里来的，防止编数，不保证数字用在了对的地方（比如「1 小时」碰巧等于某晚 60 分钟的深睡也会通过）；后者靠提示词。

### 提示词（草稿）

```text
你在写一份睡眠报告的文字部分。数字已经算好，在下面的 JSON 里。

规则：
1. 每句话都要能在 JSON 里找到依据。数字照抄，不估算，不自己算新的数。
2. 少于 3 晚时不写规律；一个原因至少出现 2 晚，才说它有影响。
3. 不打分，不评级，不和别人比，只和用户自己的前一段比。
4. 不写免责，不写「仅供参考」，不下诊断。
5. 没有数据的方面不提，不写「暂无」。
6. 引用用户的话时照原话，不改写。
7. 结论一句话，说最重要的发现；三件事按重要程度排；建议最多 3 条，具体到今晚就能做。
8. 用简短口语，中文用「」；不用中间圆点拼接。

只输出符合下面 schema 的 JSON。
```

调用方式：一次普通的模型调用（不需要工具循环），走 Pi 现有的模型配置和取消（`agent.ts`）。日志里不写 ReportFacts、用户原话和凭据。

### 样例

- [fixtures/report-writing-example.json](fixtures/report-writing-example.json)：12月7日至13日、12月12日两份报告的 ReportWriting，就是高保真里的文字，用 fixtures 算出的 ReportFacts 校验能通过（改掉任何一个数就不通过）。
- [fixtures/report-2026-12-07_2026-12-13.md](fixtures/report-2026-12-07_2026-12-13.md)：这份报告导出的 Markdown，逐字就是 `renderReportMarkdown` 应该生成的结果。

一晚的高保真里第三件事的标题写的是「比前 7 晚早睡 1 小时」，实际是 1 小时 7 分；按规则 1 数字要照抄，样例改成了「比前 7 晚早睡，深睡多了 19 分钟」，正文写「上床早了 1 小时 7 分」。

## 5. 存储

新表（SQLite，`domain/index.ts` 的 SleepStore）：

| 列 | 说明 |
| --- | --- |
| `id` | 报告 id |
| `created_at` | 写的时间 |
| `language` | zh / en |
| `night_ids` | JSON，选中的晚上 |
| `facts` | JSON，ReportFacts 快照（报告显示和导出都只用它，不重新算） |
| `writing` | JSON，ReportWriting；数字版为空 |
| `model` | 写报告用的模型名 |
| `status` | `complete`、`local`（没连 AI）、`failed`（AI 出错，数字版） |
| `input_hash` | 选中晚上的数据版本摘要；和当前不一致就是过期 |

## 6. 导出

- 入口：报告页右上角导出图标（tray-up）。「这一晚」不再单独导出。
- 保存窗口（main 进程 `dialog.showSaveDialog`）：默认文件名 `SleepClaw 12月7日至13日 7晚.pdf`（一晚是 `SleepClaw 12月12日 周六晚.pdf`）；文件类型 PDF（默认）、Markdown。
- PDF：main 进程开一个隐藏窗口，加载 renderer 的打印页（同一套报告组件，A4 版式），`webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' } })`，写到选的路径。
- Markdown：领域层按模板生成，格式见 [样例](fixtures/report-2026-12-07_2026-12-13.md)：标题行、结论（带 ✦）和下面一行、三件事、平均下来、试过的建议、接下来、每晚明细、记录；图都不放。没有 AI 结论时没有结论、三件事和接下来三块。
- 存好：底部提示「已存到「下载」」（写实际文件夹名），外链图标用 `shell.openPath` 打开文件。
- 没存上（ENOSPC、EACCES、EBUSY 等）：底部「没存上」加刷新，重新打开保存窗口；报告不受影响。

### A4 版式

| 项 | 值 |
| --- | --- |
| 页面 | 210 × 297 mm（96 dpi 下 794 × 1123），白底 |
| 边距 | 左右上 56，页脚离底 36 |
| 内容宽 | 682 |
| 第 1 页 | 封面卡（682 宽，条纹行高 16）、结论、三件事（三栏并排） |
| 第 2 页 | 这几晚（682 宽，右侧多一列醒来感觉）、平均下来（三列）、醒来感觉和试过的建议左右两栏 |
| 第 3 页 | 接下来、每晚明细（12 列：日期、上床、入睡用了、起床、在床、睡着、夜里醒着、深睡、心率、醒来、你说的、试了，字号 12）、记录（含图例：色块、蓝字、✦、虚线、空白） |
| 页脚 | 左「SleepClaw 睡眠报告　12月7日 – 12月13日」，右「1 / 3」 |
| 分页 | 每页一个 `section`，`break-after: page`；30 晚时每晚明细自动续到下一页，表头重复 |
| 一晚 | 第 1 页封面和三件事，第 2 页作息、阶段、身体、和平时比、你说的、接下来、记录 |

## 7. 版式（app 里）

内容一列 424 宽（窗口 480 减 56）。封面卡 424 宽、圆角 16、内边距 24，条纹行高 12、间距 8，左边 34 留给周几。区块之间上边一根细线（line），区块标题 t-h3，标题和细线之间 20。字号、颜色全部用 `assets/tokens.css`。

## 8. 和现有代码的关系

现在的 `Report`（`shared/types.ts`）是一次调查的报告，v7 里继续作为「这一晚」的结果（一句话、今晚试试、解读、timeline），不显示 `score`、`dimensions`、`limitations`。睡眠报告是新的类型（ReportFacts + ReportWriting + 表），不复用旧 `Report`，避免把一晚的结果和几晚的报告混在一起。
