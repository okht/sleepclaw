# 设计规范

颜色沿用月白和墨夜，字体和文字样式对齐「浅色交易设计系统」。所有数值都在 [assets/tokens.css](assets/tokens.css)（CSS）和 [assets/tokens.json](assets/tokens.json)（代码用），高保真就是用这份 CSS 画的，可以直接替换 `pi-app/src/renderer/assets/tokens.css` 和 `typography.css`。

## 窗口

| 项 | 值 |
| --- | --- |
| 默认 | 480 × 840；屏幕可用高度不够 840 时取可用高度 |
| 最小 | 400 × 640 |
| 最宽 | 720，关掉最大化（`maximizable: false`），高度随便拉 |
| 位置 | 第一次居中，之后记住位置和高度 |
| 内容 | 一列，宽 = 窗口宽 − 56，最宽 560；只有睡眠图和作息条能到 664；长页面滚动 |
| 标题栏 | 和顶栏合成一行，高 40（`WINDOW_TITLEBAR_HEIGHT` 不变）；左边字标，右边日历、齿轮，再右边是系统按钮 |
| 标题栏颜色 | 月白 `#f6f5f2`、墨夜 `#0f1013`（就是 paper），符号色用 ink；`window-chrome.ts` 里的 palette 跟着改 |

在 840 高的窗口里，「这一晚」第一层（日期、一句话、睡眠图、今晚试试）不用滚动。

## 颜色

| token | 月白 | 墨夜 | 用在哪 |
| --- | --- | --- | --- |
| paper | #f6f5f2 | #0f1013 | 窗口底色 |
| surface | #ffffff | #17181c | 卡片、输入框、选择片 |
| sunken | #eeede9 | #0b0c0e | 图标按钮悬停、选中的行 |
| line | #e4e2dc | #26272d | 分隔线、图表网格 |
| line-control | #8a8881 | #72737b | 选择片、输入框、次按钮的边框 |
| ink | #18181b | #edece8 | 正文 |
| ink-2 | #46464b | #b6b5b0 | 次要文字、文字按钮 |
| ink-3 | #69696e | #8f8e89 | 标签、刻度、单位、没看过的晚上 |
| action | #18181b | #edece8 | 主按钮、主图标按钮、底部提示 |
| on-action | #ffffff | #0f1013 | 主按钮上的字 |
| owl | #df4a44 | #df4a44 | 只用在猫头鹰和字标的句点 |
| claw | #3f5283 | #a3b2dc | 你说的（蓝字）、图上的原因标注 |
| stage-awake | #a86b3f | #e2a678 | 醒着 |
| stage-rem | #7e8db6 | #c3cce6 | REM |
| stage-core | #4b5d87 | #8d9dc9 | 核心 |
| stage-deep | #1e2841 | #5e70a5 | 深睡 |
| stage-connector | #cfccc4 | #3a3b42 | 睡眠图里阶段之间的竖线 |
| stale-bg / stale-fg | #f2ebdd / #7a5414 | #2a2416 / #e6c27a | 琥珀色：信息改了、导入没成功、没有昨晚、登录没成功 |
| danger | #b3261e | #ff8a7a | 删除这一晚、Key 不对、没发出去 |
| delta-up | #c2362c | #ff7a6b | 比前一段多（▲） |
| delta-down | #2d7a4e | #5fcb8e | 比前一段少（▼） |

- 变化一律红涨绿跌，总带三角（用 SVG 画，不用字符），不管多了是好是坏。
- 报告封面固定用墨夜渐变 `linear-gradient(180deg, #1b1f2d 0%, #0f1013 100%)` 和墨夜阶段色，月白主题下也一样。
- 外观默认跟随系统（`nativeTheme`），设置里可以固定浅色或深色。

## 字体

| 用途 | 字体 | 文件 | 字重 |
| --- | --- | --- | --- |
| 数字、英文、半角符号 | HarmonyOS Sans | HarmonyOS_Sans_Regular.ttf、HarmonyOS_Sans_Medium.ttf、HarmonyOS_Sans_Bold.ttf | 400、500、700 |
| 中文 | HarmonyOS Sans SC | HarmonyOS_Sans_SC_Medium.ttf（100–500）、HarmonyOS_Sans_SC_Bold.ttf（600–900） | 400 和 500 用 Medium 文件，700 用 Bold 文件 |

- 字体栈：`'HarmonyOS Sans', 'HarmonyOS Sans SC', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif`。拉丁字体在前，顺序不能反。
- 拉丁字体的 `@font-face` 用 `unicode-range: U+0020-007E, U+2014, U+2192` 和 `font-display: block`；中文用 `font-display: swap`。这样破折号以外的标点（「」、–、，）都走中文字体，和高保真一致。
- 只用 400、500、700；根元素 `font-synthesis: none`、`font-variant-numeric: tabular-nums`。
- 不再用 Inter、Noto Sans SC、Unbounded、宋体；去掉 `@fontsource-variable/*` 三个依赖和 GT Eesti 预览。
- ✦ 不在这两套字体里，会用系统字体，可以接受（见 08）。

**来源和许可**

- 用华为官方的原版文件（HarmonyOS-Sans.zip，华为开发者网站「设计资源」页下载，目前地址 `https://developer.huawei.com/images/download/general/HarmonyOS-Sans.zip`）。不裁子集，不转格式：许可不允许改动字体，裁子集也算改动。
- 字体文件不提交进 git。放在 `pi-app/src/renderer/assets/fonts/`，加进 `.gitignore`；新增 `scripts/fonts.cjs`：文件不在就下载官方 zip、解出这 5 个文件和许可协议、校验 SHA-256（第一次下载后把值写进脚本），放进 `prestart` 和打包前。
- 保留许可协议原文，写进 `FONT-LICENSES.md` 和 `NOTICE.md`；设置 › 关于 › 开源致谢里写明使用了 HarmonyOS Sans。
- 体积：中文两个文件各约 8 MB，拉丁三个小得多。`tests/typography.test.ts` 的字体预算从 5 MiB 改成 20 MiB。
- 设计画布里用的「OKXHarmony」是设计系统里的拉丁子集，只用于看图；这个目录的高保真已经改成原版文件名，代码里一律用原版 HarmonyOS Sans。

## 文字样式

| class | 字号/行高 | 字重 | 字距 | 用在哪 |
| --- | --- | --- | --- | --- |
| t-page | 32/40 | 700 | −0.5 | 问题、页面标题、这一晚的一句话、报告的结论和封面日期 |
| lt-card-title | 22/26 | 700 | −0.4 | 今晚试试的建议、报告的三件事和接下来的标题 |
| t-h3 | 16/20 | 700 | 0 | 区块标题：依据、设置分组、报告里每一块 |
| lt-label | 12/18 | 400 | 0 | 标签、日期、表单项名、记录一节，颜色 ink-3 |
| body | 14/21 | 400 | 0 | 正文、列表、设置里的值 |
| em | 14/21 | 500 | 0 | 正文里要强调的词、以前里的日期 |
| chip、pill、ghost、tx | 14/16 | 400 | 0 | 答案、主按钮、次按钮、文字按钮 |

标题都加 `word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance`，不在词中间断行。回访和追问的问题在高保真里是手动分行的，代码里靠 `text-wrap: balance` 就行。

## 数字和单位

| class | 字号/行高 | 字重 | 用在哪 |
| --- | --- | --- | --- |
| n-hero | 40/48 | 700 | 导入中读到的条数 |
| n-readout | 28/34 | 500 | 预留 |
| n-metric | 16/20 | 500 | 依据和报告里的数字（标签在数字上面） |
| n-table | 14/20 | 500 | 以前的时长、报告表格 |
| n-small | 12/18 | 500 | 睡眠图上方的时间段和合计 |
| lt-unit | 12/16（n-hero 里 14/20；n-metric、n-table、n-small 里 10/12） | 400 | 写在数字里的单位，ink-3，左边距 4 |

数字一律等宽（tabular-nums）。显示格式（中文和英文同步，文案在 assets/strings.json）：

| 内容 | 中文 | English |
| --- | --- | --- |
| 时长，1 小时以上 | 6 小时 52 分 | 6 h 52 min |
| 时长，整小时 | 7 小时 | 7 h |
| 时长，不到 1 小时 | 20 分钟 | 20 min |
| 时间点 | 23:15 | 23:15 |
| 时间段 | 23:15 – 06:45（en dash 两边空格） | 23:15 – 06:45 |
| 一晚 | 12月12日 周六晚 | Sat night, Dec 12 |
| 以前和明细里的一晚 | 12日 周六 | Sat 12 |
| 午睡 | 12月13日 周日午睡 | Sun nap, Dec 13 |
| 日期范围 | 12月7日 – 12月13日 | Dec 7 – Dec 13 |
| 几晚 | 7 晚 | 7 nights |
| 变化 | ▲ 28 分 / ▼ 1 小时 3 分 | ▲ 28 min / ▼ 1 h 3 min |

## 图表

所有图表用 SVG 画，带 `role="img"` 和读屏描述（比如「睡眠图：23:15 到 06:45，02:00 到 02:20 醒着」）。

**睡眠图**（这一晚第一层、报告）

- 宽 = 内容宽（424）；左边 32 放阶段名（ch-axis），右边是图。
- 四行，从上到下：醒着、REM、核心、深睡；行高 18，行间 10，图高 102。
- 时间轴从开始前的整点到结束后的整点；每小时一根竖线（line），每两小时一个刻度（ch-axis）。
- 每段是圆角 3 的色块，最窄 1.5；相邻两段之间用 1 像素竖线（stage-connector）连起来。
- 图上方一行：时间段（n-small），「睡着」「醒着」（lt-label 加 n-small）。
- 你说的原因写在那一段正上方（ch-tag-text，claw 色），比如「车声」。
- 只有在床时间时不画这张图，换成一条虚线框的作息条。

**作息条**（以前、选几晚、是这一晚吗、报告的这几晚）

- 一条，高 8，圆角 4，阶段色依次排开；只有在床时间画成 1 像素虚线框（ink-3，虚线 2 3）。
- 以前和选几晚：所有晚上画在同一条 20:00 – 10:00 的时间轴上，刻度 20:00、00:00、04:00、08:00。
- 强调某一段（三件事里的「两点醒了 20 分钟」）：其他部分透明度 0.32，这一段画成高 20 的醒着色块。

**报告封面**

- 卡片 424 宽（PDF 682），圆角 16，内边距 24，墨夜渐变。
- 一晚一行条纹，时间轴 22:00 – 08:00，行高 12（PDF 16），行间 8；左边 34 写周几；只有在床时间画虚线框；只有你说的和没有记录的晚上那一行空着。
- 一晚的报告：封面换成墨夜配色的睡眠图。

**对比横条**（报告三件事）

- 两条，标签在左，条的长度按两个数的比例，数写在条的右边（n-small）。

**醒来感觉**（报告）

- 横轴睡了多久，竖轴四种感觉（很累到精神，从下到上）；一晚一个实心点（ink），旁边写日期；只有你说的那晚画空心蓝点。

## 图标

线形图标，24 画布，线宽 1.75，颜色跟着文字（`currentColor`）。文件在 [assets/icons/](assets/icons/)。图标按钮：主操作是黑底圆 44（ibp），其他是无底圆 40（ib），图标 20；底部提示里是 36 的半透明圆，图标 18。每个图标按钮都有 `aria-label` 和 `title`。

设置是带齿的齿轮，浅色是圆加 8 根短线的太阳，两个要一眼分得开（v7.4.1 起；之前的设置图标和太阳几乎一样）。以后加新图标，先和现有的放在一起比一遍，形状不能撞。

| 图标 | 意思 | aria-label（中文 / English） |
| --- | --- | --- |
| calendar | 以前 | 以前 / Past nights |
| settings | 设置（六齿齿轮） | 设置 / Settings |
| chevron-left | 返回 | 上一步 / Back |
| close | 取消、移除、关闭 | 取消 / Cancel；移除 / Remove |
| check | 好、用这段、完成、连接 | 好 / OK；用这段 / Use this；连接 / Connect |
| arrow-up | 发送；说点别的里的好 | 发送 / Send |
| arrow-right | 跳过这一题 | 跳过 / Skip |
| skip | 直接看结果 | 直接看结果 / See the result now |
| pen | 说点别的、自己写、改 | 说点别的 / Say something else；改 / Edit |
| plus | 记一段睡眠、自己定时间、导入、放进今晚试试 | 记一段睡眠 / Add a night；放进今晚试试 / Try tonight |
| refresh | 换一个、更新、重试、再发一次、重写 | 换一个 / Another one；更新 / Update；重试 / Try again |
| question | 怎么从 iPhone 导出 | 怎么导出 / How to export |
| more | 更多 | 更多 / More |
| chevron-down、chevron-up | 依据展开、收起 | 依据 / Evidence |
| chevron-right | 设置里的行进入下一层 | （跟着那一行的名字） |
| external | 重新打开登录页、打开导出的文件 | 打开 / Open |
| logout | 退出登录 | 退出 / Sign out |
| monitor、sun、moon | 外观：跟随系统、浅色、深色 | 跟随系统 / System；浅色 / Light；深色 / Dark |
| undo | 撤销 | 撤销 / Undo |
| tray-down | 把文件拖进窗口 | 松手导入 / Drop to import |
| tray-up | 导出 | 导出 / Export |
| report | 出报告 | 出报告 / Make a report |

还用文字的：答案（很累、是这晚、换一段、先不用、不用记录）、菜单项、用 ChatGPT 登录、其他方式、依据、✦ 用 AI 再看一遍、✦ 出报告、开源致谢。这些换成图标就看不懂。

## 组件

| 组件 | class | 规格 |
| --- | --- | --- |
| 选择片（答案） | chip | 高 44，最小宽 72，左右 18，全圆角，1 像素 line-control 边，surface 底；悬停和选中都是 ink 底、白字；多选时 `aria-pressed` |
| 主按钮 | pill | 高 44，左右 24，全圆角，action 底 |
| 次按钮 | ghost | 高 44，左右 22，透明底，line-control 边 |
| 文字按钮 | tx | 14/16，ink-2，悬停下划线；上下 14 的点击区 |
| 图标按钮 | ib / ibp | 40 无底圆，悬停 sunken；44 黑底圆 |
| 输入框 | field | 高 44，圆角 10，左右 14；占位字 ink-3 |
| 分段控件 | seg | 外框全圆角，内边距 3；按钮高 36，未选 500 ink-2，选中 ink 底 400 |
| 菜单 | mi | 一行高 40，圆角 8，悬停 sunken；菜单卡宽 224，surface 底，shadow-pop，圆角 14，内边距 6，挂在更多按钮下面；删除这一晚用 danger 色，上面一根分隔线 |
| 顶部一行提示 | | body，ink-2，旁边 18 的刷新图标；没有边框（AI 出错、这次没写出结论） |
| 琥珀色提示 | | 有操作时是全圆角胶囊：stale-bg 底、stale-fg 字，内边距 4 4 4 16，右边 36 的黑底圆按钮，图标 18（信息改了、登录没成功）；没有操作时是一块圆角 12、内边距 10 14 的琥珀色底（文件不对） |
| 底部提示 | | `role="status"`，离底 28 居中，全圆角，#18181b 底白字，内边距 6 6 6 20，文字和按钮间距 16；按钮 36 半透明白圆；墨夜下也是这个颜色 |
| 区块 | | 上边 1 像素 line，标题 t-h3 离线 20；AI 写的区块标题后面跟 ✦ |
| 拖入遮罩 | | 盖住标题栏以下的整个窗口，paper 色 88% 不透明度，内边距 16；里面一个 1.5 像素 line-control 虚线框（圆角 16），中间 48 的 tray-down 图标 |
| 问点什么 | field | 高 52，全圆角，右边留 60；发送是 40 的黑底圆，离右边和上边 6 |

## 文案规则

- 不用中间圆点把两件事拼在一起；来源和状态写成一句话。
- 只写问题、答案、数字和操作，不写解释、免责和「为什么问」。
- 出问题时不弹窗，只多一行字或一个底部提示，旁边放重试或撤销。
- 中文用「」；中英文同步，键名一样（assets/strings.json）。
- 用户的原话用 claw 色，不改写；AI 写的后面带 ✦。

## 墨夜

- 同一套 token，换 `[data-theme="dark"]` 的值；页面结构完全一样。参考 [今天（墨夜）](screens/V72-G2-Home-Dark.png)、[这一晚（墨夜）](screens/V72-G1-Night-Dark.png)。
- 切换主题时通过现有的 `windowTheme` IPC 改标题栏颜色。
