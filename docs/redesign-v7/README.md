# SleepClaw 界面重做 v7.4：开发交接

2026-12-14 用户确认。这是 `pi-app/` 桌面应用全部界面、流程、文案、出错处理和睡眠报告的重做方案，拿到就能照着开发。

现在的界面（`pi-app/src/renderer/App.tsx` 的调查侧栏、过程和报告两种视图、14 题问卷）整套换掉。Pi 负责模型执行和会话、领域计算要确定且有测试、不记录凭据、测试只用合成数据，这些规矩不变（见仓库根目录 `AGENTS.md`）。

## 一句话

打开就问「昨晚睡得怎么样」，一分钟内给出一句话、一张睡眠图和一件今晚能做的事，第二天回访有没有用。想多看就点开依据；想看几晚的规律就出一份报告。

## 先看这三样

1. [完整流程图](screens/V74-01-Flow.png)：从「打开」开始，黑色粗线和数字是新用户第一天、第二天走的路，琥珀色是出问题的地方，箭头上的「兜底」是回到正常流程的路。
2. [页面](03-screens.md)：45 个页面，每页有截图、高保真、元素、跳转。
3. [开发任务](07-dev-plan.md)：按里程碑拆好，写了改哪些文件、怎么验收。

## 目录

| 文件 | 内容 |
| --- | --- |
| [01-principles.md](01-principles.md) | 产品定位、三条规则、证据怎么标、推翻了旧方案的哪些地方 |
| [02-flow.md](02-flow.md) | 信息架构、流程图、页面跳转表、app 自己判断的规则 |
| [03-screens.md](03-screens.md) | 全部页面 |
| [04-exceptions.md](04-exceptions.md) | 39 种异常和兜底 |
| [05-report.md](05-report.md) | 睡眠报告：怎么出、写什么、每个数怎么算、AI 的输入输出和提示词、导出 PDF 和 Markdown |
| [06-design-system.md](06-design-system.md) | 窗口、颜色、字体、文字和数字样式、图表、图标、组件、文案规则、墨夜 |
| [07-dev-plan.md](07-dev-plan.md) | 开发任务、对应的代码文件、验收标准、测试 |
| [08-open-questions.md](08-open-questions.md) | 还没定的问题，以及开发时先用的默认做法 |
| [assets/tokens.css](assets/tokens.css) | 颜色变量、字体、所有文字和组件样式，和高保真里用的一模一样 |
| [assets/tokens.json](assets/tokens.json) | 同样的数值，给代码用 |
| [assets/icons/](assets/icons/) | 25 个线形图标（24 画布，线宽 1.75） |
| [assets/strings.json](assets/strings.json) | 新界面的中英文文案，键完全一样，可以直接当 i18next 的资源 |
| [fixtures/nights-synthetic.json](fixtures/nights-synthetic.json) | 14 晚合成数据，以及每晚和报告必须算出的数字（可直接做测试） |
| [fixtures/report-writing-example.json](fixtures/report-writing-example.json) | 两份报告的 AI 文字样例，能通过校验 |
| [fixtures/report-2026-12-07_2026-12-13.md](fixtures/report-2026-12-07_2026-12-13.md) | 导出的 Markdown 应该长什么样 |
| [screens/](screens/) | 截图 |
| [mockups/](mockups/) | 高保真 HTML，浏览器直接打开，点按钮能跳转 |

## 怎么看高保真

`mockups/` 里的文件直接用浏览器打开。猫头鹰和字标用仓库里现有的 SVG（`assets/`、`pi-app/src/renderer/assets/`）。字体文件不在仓库里，没装时浏览器用系统字体代替，排版会差一点；要看准确的样子，按 [mockups/fonts/README.md](mockups/fonts/README.md) 放字体，或者直接看截图。

高保真是静态的：数据写死，交互只有页面之间的跳转。尺寸、颜色、字号以 `assets/tokens.css` 为准，可以直接复制。

## 版本

| 版本 | 改了什么 |
| --- | --- |
| v7 | 按第一性原理重做：一晚一页，三层披露，主要界面 6 个减到 4 个 |
| v7.1 | 窗口改成 480 × 840 的窄窗，内容一列 |
| v7.2 | 完整流程图；字体对齐浅色交易设计系统（HarmonyOS Sans）；能用图标的操作不写字；不用圆点拼接文字 |
| v7.3 | 从新用户的角度重画流程；补齐 31 种异常和兜底 |
| v7.4 | 睡眠报告：选几晚，AI 写报告，能导出 PDF 和 Markdown（异常变成 39 种） |
| v7.4.1 | 设置图标改成六齿齿轮：原来的设置图标和外观里的太阳（浅色）几乎一样 |

设计画布（需要权限）：https://claude.ai/artifact/WPJ3DxvCxbUSd4DkcJexeN 。各版本的页面都在画布里，这个目录只放 v7.4 当前要做的版本。

## 和路线图的关系

睡眠报告里的「几晚的规律」「试过的建议有没有用」属于 `docs/product/roadmap.md` 第二阶段的「阶段复盘、行动效果」，这次提前做。报告只是一个列表，能看、能导出、能删，不做文件夹和标签，不算「复杂报告管理器」。
