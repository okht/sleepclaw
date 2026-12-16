# 开发计划

按 7 个里程碑做，每个里程碑一个 PR，做完都能跑、测试都过。M1 到 M4 做完，新界面就能完整用；M5 补齐异常；M6 是睡眠报告；M7 收尾。

`pi-app/` 已经按 v7.4.1 做了一版（PR #3）。v7.5 的三处功能和 v7.6 的视觉规矩是在它上面改，按最后的 M8、M9 做；M1 到 M7 里写的文件名和现在的代码对不上时，以现在的代码为准（比如加上记录在 `screens/Records.tsx`，流程的命令在 `night-flow.ts`）。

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
- `screens/Settings.tsx`：一页六组（AI、关于我、记录、外观、语言、关于；v7.6.1 改成五组，见 M9）。AI 的几种样子对应 `SubscriptionState`：`signed-out` 没连、`signing-in` 登录中（「没有自动跳回？」展开粘贴框，走现有的 `submitSubscriptionCode`）、`signed-in` 已连接、登录失败时显示「没登录上 ChatGPT」；API Key 用现有的 `configure`。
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

- 墨夜：每页切深色截图，和 [今天（墨夜）](screens/V76-G2-Home-Dark.png)、[这一晚（墨夜）](screens/V76-G1-Night-Dark.png) 的配色一致；报告封面在两种主题下都是深色。
- English：strings.json 中英文键完全一样、没有空值（测试）；英文下长文案不溢出 424 宽（截图看一遍）。
- 无障碍：所有图标按钮有 `aria-label` 和 `title`；底部提示 `role="status"`；菜单 `role="menu"`；图表有读屏描述；Tab 顺序和视觉顺序一致；`prefers-reduced-motion` 时写报告中的条纹不做动画。
- 清理：删掉旧界面用不到的代码和样式、`ui-model.ts` 里用不到的函数、旧的 i18n 键；更新 `docs/architecture/pi-desktop.md` 的界面部分。

## M8 v7.5：回看一晚、关于我自己加、进度、以前的总览

改哪里：

- `src/renderer/route.ts`：新页 `review { nightId }`。以前里点今天这一晚（今天回答过醒来感觉的那晚）还是进 `night`，点更早的晚上进 `review`（02-flow.md 判断规则 10，08 第 26 条）；∧ ∨ 在 `review` 之间换，∧ 到了今天这一晚就换成 `night`；返回回到 `past`，带上刚看的那一晚，那一行叠 overlay-2。
- `src/renderer/screens/Night.tsx`：加回看的样子（可以拆成 `Review.tsx`）：顶上返回、日期（t-h3）、Pager（∧ 后一晚、∨ 前一晚，到头的那个 disabled）、更多；一句话和睡眠图照旧；「你说的」放到第一层，用 Evidence 里现有的改答案（`editAnswer`），改了照旧出「信息改了」；「那晚的建议」卡片代替今晚试试，小标签写回访结果（helped、unhelpful、还没回访写「还没试」，文案在 strings.json 的 `review`）；依据展开后只有记录和 ✦ 解读。只有你说的那晚：几点睡几点起空着时显示「—」和加号，加号进自己定时间（`CustomRange`），用这段以后回到 `review`。
- `src/domain/questions.ts`：`profileFields`（默认 5 项）不变；新增 `profileExtras`：`exercise`、`nap`、`alcohol`、`kids`、`partner`、`commute`、`health`（名字在 strings.json 的 `profile.suggest`）；自己写的名称存成 topic `custom:<名称>`，名称去掉首尾空格，最多 20 个字，不能和已有的重名。
- `src/domain/index.ts`：`setProfile` 接受默认 5 项、`profileExtras` 和 `custom:` 开头的 topic；内容空着时，默认 5 项存成 null（显示「—」），其他的整条删掉（08 第 25 条）。本地题库只问默认 5 项；交给 AI 的背景里带上全部关于我，自己写的用它的名称。
- `src/domain/night-library.ts`：新增纯函数 `pastSummary(rows, today)`，算以前的总览（08 第 23 条）；不到 3 晚时返回 `{ milestone: { logged, target: 3 } }`。
- `src/renderer/screens/Past.tsx`：最上面放总览卡片（n-readout 的平均睡着、变化标签、记了几晚、几条有用；点了和报告图标一样进选几晚，最近 7 晚选好）或「再记 n 晚，就能看出规律」加三段进度；每一晚一行改成两层（左 56 日期，中间 8 高的睡眠条，右 92 感觉和时长），时间刻度写在月份那一行。
- `src/renderer/components/ui.tsx` 的 `Toolbar`：中间放 `Progress`（四段）；`Today.tsx` 的 Today、Question、Working 和 `Records.tsx` 的 AddRecord、Importing、Confirm、PickSleep、CustomRange 都传当前在第几段、填了多少（02-flow.md 判断规则 9）；Question 在题目上方写「n / 总题数」。
- `src/renderer/screens/Settings.tsx`：关于我按 06 的「卡片和行的规矩」第 7、9 条：组名右边加号弹出加一项菜单（已经加过的不出现，08 第 24 条），选了在卡片最后多一行写内容，✓ 或回车存，Esc 或点别处不存；每一行点笔原地改。
- `src/night-flow.ts`、`src/main.ts`：`setProfile` 已在 `allowed` 里，不用加新命令；回看用现有的 `select`、`editAnswer`。

测试：

- `pastSummary`：用 fixtures 的 14 晚，结果等于 `expected.pastSummary`（6 小时 52 分、▲28 分、14 晚、2 条有用）；只有 2 晚时返回 milestone；任何一边不到 3 晚不出变化。
- 关于我：加 `exercise`、加 `custom:宠物`、重名报错、名称太长报错、删空以后默认项变 null 而自己加的被删掉；本地题库不会问到 `profileExtras` 和 `custom:`。
- `v7-route.test.ts`：02-flow.md 跳转表里新加的行（以前到回看一晚、∧ ∨、回看到自己定时间再回来、加一项菜单）。
- 界面：回看一晚的 Pager 有 `aria-label`（后一晚、前一晚），到头 disabled；进度 `role="progressbar"`，`aria-valuetext` 是「第 3 步，共 4 步：问题 1 / 3」；回看页没有今晚试试。

验收：从以前点开 12月12日 能看出是哪一晚、能改醒来感觉、∧ ∨ 能一晚一晚翻；关于我能加运动、自己写宠物、改、删；一晚的流程每一步都看得到进度；截图和 screens/ 里同名的图对得上。

## M9 v7.6：卡片和行的规矩、顶栏按钮

只动样子，不动流程和文案。

- `src/renderer/assets/tokens.css`：换成新的 [assets/tokens.css](assets/tokens.css)。新加的 class：`card`、`rw`（`two`、`ic`、`ed`）、`tt`、`tn`、`ts`、`v`（`you`）、`fi`（`on`）、`chip s`、`pill s`、`seg c`、`ib s`、`ib f`、`tag`、`pager`、`tb`；新加的变量：`--overlay-1/2/3`、`--stroke-soft`、`--stroke-control`、`--track-todo`、`--track-current`（墨夜下换成白色）、圆角和行高。
- `src/renderer/components/ui.tsx`：新增 `Card`、`Group`（组名、右边的加号、卡片）、`Row`（名字、第二行小字、值、一个操作图标）、`EditRow`（输入框加 ✓）、`Tag`、`Delta`（变化标签）、`Pager`、`Progress`、`TitleButton`；`Chip`、`Pill`、`IconButton` 加 `size="s"`，`IconButton` 加 `faint`，`Segmented` 加 `compact`。原来的 `Section` 只留给报告页。
- `src/renderer/App.tsx` 的 `Header`：日历和齿轮换成 `TitleButton`（32 × 32，圆角 8，图标 18，当前界面叠 overlay-3）；右边只有最小化和关闭（`window-chrome.ts` 里已经是 `maximizable: false`）。
- `src/renderer/screens/Settings.tsx`：五组卡片（AI、关于我、记录、通用、关于），见 03-screens.md 的设置几页。ChatGPT 一行的小字写没有连接、在浏览器里完成登录、没登录上（琥珀色）或已连接，右边是登录、×、重试或退出；连好以后多一行模型。
- `src/renderer/components/Evidence.tsx`、`screens/Night.tsx`：今晚试试、依据、记录、你说的、✦ 解读都是卡片；依据是一行卡片加箭头。
- `src/renderer/screens/Records.tsx`：选一段睡眠的列表放进一张卡片，当前这段叠 overlay-2、右边勾。
- `screens/Today.tsx` 的 Question：追问的时间条按 03-screens.md 的追问（连了 AI）改：整晚一条 12 高，问到的那段原色，其余淡掉，两头写入睡和醒来的时间。

测试：改 `tests/v7-tokens.test.ts`，tokens.json 的 `v76.tints` 和 tokens.css 两种主题的变量一致；组件里不写死 `rgba(24,24,27,`（grep 测试）；UI 测试里设置页有五个组名、每个图标按钮有 `aria-label` 和 `title`。

验收：所有页面和 screens/ 里同名的截图对得上（浅色和墨夜各看一遍）。

## 设计文档第 1 到 41 条落在哪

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
| 37 | 回看一晚：知道在看哪一晚，能改你说的，能翻前后一晚 | M8 | route.ts、screens/Night（或 Review） |
| 38 | 关于我：默认 5 项加自己加 | M8 | questions.ts、domain/index.ts、screens/Settings |
| 39 | 一晚的流程有进度，问题页写 1 / 3 | M8 | ui.tsx（Toolbar、Progress） |
| 40 | 以前的总览和刚开始用的里程碑 | M8 | night-library.ts、screens/Past |
| 41 | 卡片和行的规矩、顶栏按钮、墨夜下的叠色 | M9 | tokens.css、ui.tsx、App.tsx、Settings、Night、Evidence |
