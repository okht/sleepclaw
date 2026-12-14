# 开发计划

按 7 个里程碑做，每个里程碑一个 PR，做完都能跑、测试都过。M1 到 M4 做完，新界面就能完整用；M5 补齐异常；M6 是睡眠报告；M7 收尾。

## 开工前

- 只改 `pi-app/`，守 `AGENTS.md`：用 apply_patch 改文件；领域计算确定、有测试；不记录凭据；测试只用合成数据；不提交构建、数据库、用户记录和依赖目录。
- 跑起来：`cd pi-app`，`npm install`，`node scripts/fonts.cjs`（M1 加的，下载字体），`npm start`，`npm test`。
- 对照：每做完一页，用现有的 UI 测试模式（环境变量 `SLEEPCLAW_UI_TEST=1`，`capturePreview`）截图，和 [screens/](screens/) 里同名的图并排看；窗口 480 × 840，浅色。
- 数字以 [fixtures/nights-synthetic.json](fixtures/nights-synthetic.json) 为准：`expected` 里的每个数都要有测试覆盖。

## 概念怎么落到现有代码

| 新界面里的 | 现有代码里的 | 改动 |
| --- | --- | --- |
| 一晚 | Investigation（一个睡眠段一个） | 点醒来感觉时创建；goal 是感觉或自己写的话 |
| 醒来感觉 | fact `recovery`（sleep） | 四个值：很累、有点累、还行、精神（存 `very_tired` 等代码，显示走 strings.json） |
| 这一晚的结果 | Report（一句话 `summary`，今晚试试 `action`，`aiInterpretation`，`timeline`） | 界面不显示 `score`、`dimensions`、`limitations`、`plan` |
| 今晚试试的好、换一个 | Feedback `accepted`、`cannot` | |
| 第二天回访 | Feedback 新增 `helped`；没什么用 `unhelpful`；没试 `later` | 新增 |
| 以前 | investigations 和 candidates 按晚合并 | 新增合并函数 |
| 睡眠报告 | 没有 | 新表 `sleep_reports`，新类型 ReportFacts、ReportWriting（05-report.md） |

## M1 窗口、字体、颜色、图标、基础组件

改哪里：

- `src/window-chrome.ts`：palette 改成月白 `#f6f5f2` / `#18181b`、墨夜 `#0f1013` / `#edece8`；新增纯函数 `windowBounds(workArea, saved?)`，返回 480 × min(840, 可用高度)、最小 400 × 640、`maxWidth: 720`，有保存的位置就用（确认还在某块屏幕里）。
- `src/main.ts`：BrowserWindow 用 `windowBounds`，`maximizable: false`；`moved`、`resized` 后（防抖 500 ms）把位置和高度写进 home 目录的 `window.json`；主题跟随系统时监听 `nativeTheme.on('updated')`，通过现有的 `windowTheme` 同步标题栏。
- 字体：新增 `scripts/fonts.cjs`（06-design-system.md 的「来源和许可」）；`.gitignore` 加 `pi-app/src/renderer/assets/fonts/`；`webpack.renderer.cjs` 的资源规则加 `ttf`；`package.json` 去掉三个 `@fontsource-variable/*`，`prestart` 和打包前先跑 `fonts.cjs`；`FONT-LICENSES.md`、`NOTICE.md` 写 HarmonyOS Sans。
- `src/renderer/assets/tokens.css`：换成 [assets/tokens.css](assets/tokens.css)（里面的字体路径 `./fonts/…` 正好对应 `src/renderer/assets/fonts/`）；`typography.css` 删掉（GT Eesti 预览一起去掉）；`index.tsx` 去掉 fontsource 的 import。
- 图标：新增 `src/renderer/components/icons.ts`，把 [assets/icons/](assets/icons/) 的 25 个 path 写成数据；`Icon.tsx` 统一画 `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">`，不用加 svg loader。
- 组件：新增 `src/renderer/components/ui.tsx`：Chip、Pill、Ghost、TextButton、IconButton（必须传 label，同时写 `aria-label` 和 `title`）、Field、Segmented、Menu、Toast、StatusLine、StaleBanner、Section、Num（数字加单位）。规格见 06。

测试：

- 改写 `tests/typography.test.ts`：5 个字体文件存在、许可协议存在、合计小于 20 MiB；字体栈拉丁在前；不再引用 fontsource。
- 改 `tests/window-chrome.test.ts`：新 palette；`windowBounds` 在 1080、768、720 高的屏幕上的结果；保存的位置不在任何屏幕里时居中。
- 新增 `tests/v7-tokens.test.ts`：tokens.json 里每个颜色在 renderer 的 tokens.css 里值一样；icons.ts 和 docs 里的 svg path 一样；IconButton 不传 label 时类型报错（`tsc`）。

验收：窗口打开是 480 × 840，不能最大化，拉不宽于 720；中英文字体对；`npm test`、`npm run typecheck` 通过。

## M2 一晚的领域层

改哪里：

- 新增 `src/domain/night.ts`（纯函数）：
  - `nightMetrics(stages, inBed?)`：在床、睡着、醒着、入睡用了、夜里醒着、夜里醒来、最长一次、各阶段、上床和起床（距 18:00 的分钟数）。口径见 05-report.md 第 3 节。
  - `currentNight(now, candidates)`：「这一晚」是哪一晚（02-flow.md 判断规则 1，含半夜打开）。
  - `launchDecision(state, now)`：`broken`、`night`、`resume`、`checkin`、`first`、`today`（02-flow.md 判断规则 1 到 3、8）。
  - 显示格式：`formatDuration`、`formatClock`、`nightLabel`（06-design-system.md 的格式表，中英文）。
  - `pastNights(investigations, candidates, reports)`：以前的列表，按晚合并；没看过的晚上标出来。
- `src/domain/index.ts`（SleepStore）：
  - `startNight({ night, feeling?, text? })`：创建 Investigation，存 `recovery` 事实或自己写的话；每一步随时存（中途关掉能接着）。
  - 删除可撤销：store 不变，controller 管（见 M3）。
  - 自动备份：成功打开后，一天一次 `VACUUM INTO` 到 home 目录的 `backups/`，留最近 7 份。打开失败（读不出、不是数据库、结构不对）时不碰原文件，把最近一份备份的时间带给界面；`restoreBackup` 先把坏文件改名留着再拷回备份；`resetData` 把坏文件改名留着，从空库开始。
  - 导入整体一个事务：取消或失败全部回滚；文件里没有要的那一晚时，其他晚上照样存；重复导入按时间去重（已有，补测试）。三种文件不对统一成一个错误码 `IMPORT_NO_SLEEP`。
- `src/shared/types.ts`：`Feedback.choice` 加 `helped`；`Question` 加 `options?: string[]`、`multi?: boolean`。
- `src/domain/questions.ts`：每晚最多 3 题，其中档案题最多 1 道；本地题库（没连 AI 时）：

  | 顺序 | 题 | 答案 | topic |
  | --- | --- | --- | --- |
  | 1 | 睡前有什么和平时不一样？ | 多选：喝了咖啡、喝了酒、吃得晚、压力大、手机看到很晚、外面吵、都没有 | `recent_context` |
  | 2 | 记得夜里醒过几次吗？ | 没醒过、1 次、2 次、3 次以上、记不清 | `remembered_awakenings` |
  | 3 | 关于我里还空着的第一项（年龄、平时几点睡几点起、工作、咖啡、卧室） | 见 assets/strings.json 的 `profile` | 对应的档案 topic |

  去掉每题的 `reason`（「为什么问」不再显示）。
- `src/tools.ts`：`sleep_question` 加 `options`（最多 6 个，每个最多 12 个字）和 `multi`；工具里也检查每晚 3 题的上限。
- `src/domain/report.ts`：本地一句话模板。有记录：「睡了 7 小时，醒着 30 分钟，其中两点醒了 20 分钟。」（最长那次醒来超过 10 分钟才写后半句）；没有记录：只复述你说的，原话不改。本地今晚试试按「睡前」的答案查一张小表，没有命中用默认一条（见 08）。

测试（新增 `tests/v7-night.test.ts`）：

- fixtures 的 14 晚逐晚比 `expected.perNight`（包括 12月13日最后起床前那 3 分钟不算夜里醒着）。
- `launchDecision` 每个分支；`currentNight` 在 23:30、00:30、07:00、14:00 打开。
- 备份：写入、留 7 份、恢复、坏文件改名不删。
- 导入：中途取消一条不留；文件不对时什么都不存；没有昨晚时其他晚上存了。
- 问题上限：第 4 题不出；档案题一晚只出一道。

## M3 今天、记录、问题、整理中、这一晚

改哪里：

- `src/renderer/App.tsx` 重写：顶栏（字标、日历、齿轮）＋按 `route.ts` 显示一页。旧的侧栏、调查列表、过程和报告两种视图、问卷进度条、连接面板全部去掉。
- 新增 `src/renderer/route.ts`（纯函数）：快照和界面状态 → 现在是哪一页，规则就是 02-flow.md 的跳转表。
- 新增页面组件（`src/renderer/screens/`）：Launch、Today（第一次、平时、说点别的、回访）、AddRecord（第一次、怎么导出、文件不对、没有昨晚）、Importing、DropOverlay、IsThisNight、PickSleep、CustomRange、Followup、BasicQuestion、Working、Night（第一层、依据、信息改了、追问、更多菜单、没连 AI 的两种、AI 出错）。
- 新增图表组件：`StageChart.tsx`（用 `report.timeline` 画睡眠图）、`Strip.tsx`（作息条）。规格见 06 的「图表」。
- `src/controller.ts` 新增方法（`main.ts` 的 `allowed` 同步加）：`startNight`、`checkin`、`deleteNight`、`undoDelete`、`chooseNight`。删除：snapshot 里先藏起来，6 秒后提交；`undoDelete` 取消；关 app 时还没提交的就提交。「直接看结果」用现有的 `report`；去掉 `reportLocal`、`continueLocal` 和 `localCollection` 模式。
- `src/renderer/i18n.ts`：资源换成 [assets/strings.json](assets/strings.json)（复制到 `src/renderer/strings.json`）。
- `MarkdownText.tsx` 留着，只用在 ✦ 解读和追问的回答。

测试：

- 新增 `tests/v7-route.test.ts`：02-flow.md 跳转表的每一行。
- 新增 `tests/v7-ui-night.test.ts`、`tests/v7-ui-today.test.ts`：沿用 `renderToStaticMarkup` 的写法；检查每页只有设计里的元素（比如今天只有一个问题、四个答案和一个笔图标），所有图标按钮有 `aria-label` 和 `title`，界面里没有中间圆点。
- 旧界面的测试在这一步改写或删除：`ui-render`、`ux-ui`、`b02-ui`、`b04-ui`、`b05-ui`、`b06-ui`、`ux-questionnaire-progress-ui`、`ux-progress-routing`、`ui-model`。领域、controller、导入和 agent 的测试不动。

验收：第一天、第二天（02-flow.md 的 15 步）能从头走到尾；没连 AI 也能走完；截图和 screens/ 对得上。

## M4 以前和设置

改哪里：

- `screens/Past.tsx`：标题「以前」，右上报告图标（M6 前先隐藏）和加号；按月分组，一晚一行，所有作息条画在同一条 20:00 – 10:00 时间轴上；没看过的晚上灰字，点了从「是这一晚吗」开始。
- `screens/Settings.tsx`：一页六组（AI、关于我、记录、外观、语言、关于）。AI 的几种样子对应 `SubscriptionState`：`signed-out` 没连、`signing-in` 登录中（「没有自动跳回？」展开粘贴框，走现有的 `submitSubscriptionCode`）、`signed-in` 已连接、登录失败时显示「没登录上 ChatGPT」；API Key 用现有的 `configure`。
- 从「✦ 用 AI 再看一遍」进设置时带上那一晚；连好以后返回，自动对那一晚调用 `report`。
- 外观（跟随系统、浅色、深色）和语言存进 settings；默认跟随系统。
- 记录：列出导入的文件和日期范围，× 移除（`deleteImport`），加号导入；导入入口还有加上记录页和拖进窗口。

测试：`tests/v7-ui-settings.test.ts`（每种 AI 状态的元素；API Key 输入框是 `type="password"`、`autocomplete="off"`）；`pastNights` 的合并和排序。

## M5 异常和兜底

按 [04-exceptions.md](04-exceptions.md) 的 39 种逐条做，每条至少一个测试（能在领域或 controller 测的不在界面测）。重点：

- 错误码收拢：导入（`IMPORT_CANCELLED`、`IMPORT_NO_SLEEP`），AI（出错、超时、没联网、空内容一律走本地结果，结果页一行加重试；`AUTH_FAILED` 或登录过期时那一行写「要重新登录」，点了进设置），追问（`send` 失败时那句话留着，标「没发出去」，加 `retrySend`）。
- 出问题时不弹窗：去掉 `dialog.showErrorBox` 以外的所有弹窗（启动彻底失败时的那个保留）。
- 题都跳过照样出结果；没联网时用到 AI 的地方先给本地结果；窗口很矮时滚动。

## M6 睡眠报告

改哪里（细节都在 [05-report.md](05-report.md)）：

- 新增 `src/domain/sleep-report.ts`（纯函数）：`reportFacts(nights, range, language)`（平均、前一段、变化、比较、醒来感觉的点、试过的建议、记录说明）、`validateWriting(writing, facts)`、`renderReportMarkdown(facts, writing)`、`reportInputHash(nights)`。
- SleepStore：新表 `sleep_reports`（`PRAGMA user_version` 2 → 3 的迁移），新增、列出、删除（可撤销）、标记过期。
- 写报告：在 `src/agent.ts` 加一个一次性的模型调用（05 的提示词和 schema，不用工具循环），校验不过带着错误重写一次，再不过就存数字版。可以取消。
- `src/controller.ts`：`reportCreate { nightIds }`、`reportRetry { id }`、`reportRewrite { id }`、`reportDelete { id }`、`reportAsk { id, text }`。
- `src/main.ts`：新 IPC `sleepclaw:export-report { id }`：`dialog.showSaveDialog`（PDF 默认、Markdown）；PDF 用隐藏窗口加载打印页（`#print/<id>`），`webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' } })`；Markdown 用领域层生成；返回路径或错误码；「打开」走 `shell.openPath`。去掉旧的 `openReports`（打开报告文件夹）和每次自动写 Markdown 到 reports 文件夹的做法。
- 界面：以前最上面的报告列表、SelectNights、Writing、Report（几晚、一晚、数字版）、打印页 `ReportPrint.tsx`（A4 三页版式）、导出的两种底部提示；这一晚菜单的「出报告」。

测试（新增 `tests/v7-sleep-report.test.ts`）：

- 用 fixtures 算 12月7日至13日和 12月12日两份报告，所有数等于 `expected`。
- 早晚分组、原因分组（外面吵）、一晚分段（12月12日两点前后的深睡 70 和 10）、前一段没有记录时不比、少于 3 晚时没有跨晚的比较、只有你说的晚上。
- `validateWriting`：[fixtures/report-writing-example.json](fixtures/report-writing-example.json) 两份都通过；改一个数字就不通过；引用不存在的 comparison 不通过；`focus` 不是一段醒着不通过。
- `renderReportMarkdown` 的结果和 [fixtures/report-2026-12-07_2026-12-13.md](fixtures/report-2026-12-07_2026-12-13.md) 逐字一致。迁移：旧库升级后原数据不变。
- 导出：ENOSPC、EACCES、EBUSY 都映射成「没存上」。

验收：没连 AI 能出数字版；连了 AI 写出的报告每个数字都对得上；PDF 三页和 [A4 PDF](screens/V74-P1-PDF.png) 对得上。

## M7 墨夜、English、无障碍、清理

- 墨夜：每页切深色截图，和 [今天（墨夜）](screens/V72-G2-Home-Dark.png)、[这一晚（墨夜）](screens/V72-G1-Night-Dark.png) 的配色一致；报告封面在两种主题下都是深色。
- English：strings.json 中英文键完全一样、没有空值（测试）；英文下长文案不溢出 424 宽（截图看一遍）。
- 无障碍：所有图标按钮有 `aria-label` 和 `title`；底部提示 `role="status"`；菜单 `role="menu"`；图表有读屏描述；Tab 顺序和视觉顺序一致；`prefers-reduced-motion` 时写报告中的条纹不做动画。
- 清理：删掉旧界面用不到的代码和样式、`ui-model.ts` 里用不到的函数、旧的 i18n 键；更新 `docs/architecture/pi-desktop.md` 的界面部分。

## 设计文档第 1 到 36 条落在哪

| 条 | 内容 | 里程碑 | 主要文件 |
| --- | --- | --- | --- |
| 1 | 以「晚」为单位，点感觉就创建 | M2 | domain/index.ts、night.ts |
| 2 | 开始时不选范围，午睡和片段在换一段里 | M3 | screens/PickSleep、CustomRange |
| 3 | 每晚最多 3 题，档案题最多 1 道，题带选项 | M2 | questions.ts、tools.ts |
| 4 | 只有一个看结果，失败自动出本地结果 | M3、M5 | controller.ts |
| 5 | 去掉 localCollection 模式 | M3 | controller.ts |
| 6 | Feedback 加 helped，回访 | M2、M3 | types.ts、screens/Today |
| 7 | 本地一句话模板 | M2 | domain/report.ts |
| 8 | 删除可撤销 | M3 | controller.ts |
| 9 | 主题、语言默认跟随系统 | M4 | main.ts、Settings |
| 10 | 以前按晚合并 | M2、M4 | night.ts、screens/Past |
| 11 | 用 timeline 画睡眠图 | M3 | StageChart.tsx |
| 12 | 过期提示说出改了哪一项 | M3 | screens/Night |
| 13 | 不显示 plan、dimensions、score、limitations | M3 | screens/Night |
| 14 | 顶栏和标题栏合一，没有晚上时藏日历 | M1、M3 | window-chrome.ts、App.tsx |
| 15 | 导入入口三个 | M3、M4 | AddRecord、DropOverlay、Settings |
| 16 | 来源只在同一晚有两个时出现 | M3 | PickSleep |
| 17 | 导出这一晚（被 36 替代） | M6 | |
| 18 | 窄窗 | M1 | window-chrome.ts、main.ts |
| 19 | 字体 | M1 | fonts.cjs、tokens.css |
| 20 | 文字样式 | M1 | tokens.css |
| 21 | 图标按钮 | M1 | icons.ts、ui.tsx |
| 22 | 文案 | M3 | strings.json |
| 23 | 打开时的判断 | M2 | night.ts |
| 24 | 连了 AI 就追问，没连只问基础题 | M2、M3 | questions.ts、route.ts |
| 25 | 启动检查和自动备份 | M2 | domain/index.ts |
| 26 | 中途恢复 | M2 | domain/index.ts |
| 27 | 导入事务 | M2 | domain/index.ts、importer.ts |
| 28 | AI 失败先给本地结果 | M5 | controller.ts |
| 29 | 追问失败能重发 | M5 | controller.ts |
| 30 | 导出失败能重试 | M6 | main.ts |
| 31 | 登录失败、Key 不对 | M4、M5 | Settings、subscription.ts |
| 32 | 报告对象 | M6 | sleep-report.ts、domain/index.ts |
| 33 | 选几晚 | M6 | screens/SelectNights |
| 34 | 写报告：本地算数，AI 写字 | M6 | sleep-report.ts、agent.ts |
| 35 | 报告页 | M6 | screens/Report |
| 36 | 导出 PDF 和 Markdown | M6 | main.ts、ReportPrint.tsx |
