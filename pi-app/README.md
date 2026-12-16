# SleepClaw 桌面版

Windows x64 本地睡眠记录应用。桌面流程依据 [v7.4.1 交接稿](../docs/redesign-v7/README.md) 实现。v7.4.1 指交互设计版本，程序版本由 `package.json` 管理。

[查看应用截图](../README.md) · [7 晚 PDF 示例](../assets/demo/v7/week.pdf) · [Markdown 示例](../assets/demo/v7/week.md)

## 首次运行

从源码启动时，在 PowerShell 7 中进入 `pi-app/`，先运行 `npm ci`，再运行 `npm start`。首次准备字体和运行依赖需要联网。已有免安装版时，直接打开目录中的 `sleepclaw.exe`。

首次打开可以直接记录昨晚的感受。右上角的六齿齿轮打开「设置」，「外观」里的太阳切换到浅色模式。示例中的健康记录和解读均为合成内容，应用首次启动时不会载入这些示例。

## 使用

1. 打开 `out/SleepClaw-win32-x64/sleepclaw.exe`。直接运行时保留同目录的资源和 DLL。安装器在 `out/make/squirrel.windows/x64/SleepClaw-Setup.exe`。
2. 选醒来感觉，或点笔写自己的话。支持拖入 Apple Health 的 ZIP 或 XML，也可以选「先不用」。在 iPhone 的「健康」中点头像，选择「导出所有健康数据」，将 `export.zip` 传到电脑。
3. 确认睡眠段。多个来源优先选手表。需要换设备、改时间或选午睡时用「换一段」。设备记录按来源的当地时间显示。没有匹配设备时，手填的时间保留为自述。
4. 最多补充三道题，其中最多一道个人档案题。可以跳过或直接看结果。打开「依据」后可以修正回答。更新会保留先前版本。
5. 接受「今晚试试」后，次日打开可回访。在「以前」选一晚或多晚，生成、查看或导出 A4 PDF 与 Markdown。没有连接模型也能使用本地分析与导出。
6. 在「设置」中管理 AI、档案、来源文件、外观和语言。首次启动跟随系统。可选中文或 English、浅色或墨夜。

## 开发和验证

使用 PowerShell 7、Node.js 24.13 或更新版和 Windows x64。以下命令从 `pi-app/` 执行。

```powershell
npm ci
npm start
```

```powershell
npm run typecheck
npm test
npm run make
npm run smoke
npm run verify:desktop
```

- `npm run test:v7` 单独验证新版的数据、路由、界面、Pi 调用与报告。`npm run package` 仅构建可运行目录，`make` 追加 Squirrel 安装器。当前没有配置代码签名。
- `scripts/fonts.cjs` 在测试、启动和打包前核对五份原版 HarmonyOS Sans 字体及许可的 SHA-256。首次需要从华为获取原包。离线构建可以将 `SLEEPCLAW_FONT_ARCHIVE` 指向原始 ZIP。解压内容和构建产物不提交。
- `smoke` 从实际可执行文件测试 SQLite、Pi、工具调用和本机模拟服务。`verify:desktop` 在独立目录以合成数据驱动打包后的 Electron，依次检查首次使用、报告、模拟 AI、次日回访、损坏库重置及恢复备份，截屏和报告写到 `output/verification/`。测试使用 127.0.0.1 的 9337 端口，按顺序运行。两者均不需要真实凭据或健康文件。
- 默认使用 `out/SleepClaw-win32-x64/sleepclaw.exe`，可以用 `SLEEPCLAW_SMOKE_EXECUTABLE` 指定待测路径。实际在线账号授权和干净系统安装需要独立验证。

## 桌面架构

| 位置 | 职责 |
| --- | --- |
| `src/main.ts`、`preload.ts` | 窗口及系统外观、受限 IPC、文件对话框、安全存储、隔离的打印窗口 |
| `src/worker.ts`、`controller.ts`、`night-flow.ts` | 独立进程、启动恢复、事务取消、对话、失败重试和六秒撤销 |
| `src/domain/night.ts`、`night-library.ts` | 来源和时间区间、阶段去重、跨夜归属、历史记录、回访 |
| `src/domain/sleep-report.ts`、`report-store.ts`、`report-format.ts` | 指标、比较、文字校验、版本摘要、持久化和 Markdown |
| `src/renderer/` | React 单栏流程、双语资源、图表、键盘操作和 A4 版式 |

## 模型和本地数据

- 默认不连接模型。可以在「设置」登录 ChatGPT，或使用 OpenAI、Anthropic 及兼容协议的 API Key。授权页未自动跳回时，可以粘贴浏览器最后的完整回调地址。连接测试使用无健康数据的测试工具。远程服务需要 HTTPS，本机回环地址可用 HTTP。
- 桌面 AI 请求由 Pi 执行。连接后，相关夜晚的结构化记录、回答和必要的对话上下文会交给选定服务。原始 Apple Health 存档留在本机。统计由本地代码计算。报告文字校验不通过时重试一次，再失败保留数字版。
- 默认数据目录为 `%USERPROFILE%\.sleepclaw-pi`。`SLEEPCLAW_HOME` 可指定独立目录。`credentials.bin` 和 `chatgpt-auth.bin` 使用 Electron safeStorage 加密。SQLite、备份和用户导出的文件可能含敏感内容，按普通本机文件保存。
- 文件导入逐条读取，失败和取消会回滚事务。重复记录由关联表去重。支持原始 XML 或仅含一份 `export.xml` 的 ZIP。当前上限为 XML 2 GiB、相关记录 100 万条、ZIP 2 万个条目和 1000 倍压缩比。
- 数据库版本 3 保存夜晚、回答、反馈、对话、计划与报告快照。打开后每天备份一次，只留最近七份。恢复或重新开始时，原库及日志移到 `recovery/`。旧库会在打开时迁移。
- 删除夜晚会移除其回答、结果、回访和对话。原始导入文件、共享档案、独立报告快照、已导出的文件和备份仍然保留。需要时另行删除相应报告或移除导入记录。编辑或移除来源不会暗中改写已生成报告，重新生成会得到新版本。

## CLI

CLI 与桌面共享领域层。避免两个进程同时写同一数据目录。CLI 可以继续使用原有工具和 Pi 会话，桌面不会自动把每晚的结果导出到 `reports/`。

```powershell
npm run cli -- --help
npm run cli -- --lang zh
npm run cli -- --import 'C:\data\export.zip'
npm run cli -- --resume <investigation-id>
npm run cli -- --print '整理这次睡眠'
```

CLI 使用环境变量 `SLEEPCLAW_API_KEY`，或对应协议的 `OPENAI_API_KEY`／`ANTHROPIC_API_KEY`。不在命令行参数中传密钥。通过 `--configure --provider openai --model <id> --base-url <url>` 测试并保存模型元数据。桌面安全存储的密钥不会由 CLI 解密。开发 CLI 需要 Node。Windows 桌面运行时自带 Node。

交互命令：`/new`、`/skip`、`/report`、`/ask <问题>`、`/exit`。CLI 与桌面不要同时写同一 Home。分别使用 `--home`／`SLEEPCLAW_HOME` 可创建独立实例。

## 构建边界

`node_modules/` 是开发依赖，`runtime/` 和 `runtime-bundle/` 是生成的生产运行时，`.webpack/` 和 `out/` 是构建输出。这些目录都不应提交。依赖由 `package-lock.json` 和 `runtime-lock.json` 锁定。独立运行目录需要保留 `resources/` 下的程序、运行时、图标和许可文件，详细信息见 [开源致谢](NOTICE.md)。
