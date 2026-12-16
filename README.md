<div align="center">
  <img src="./assets/sleepclaw-lockup.svg" alt="SleepClaw" width="420">
  <p><b>Make sense of last night's sleep.</b></p>
  <a href="#status"><img src="https://img.shields.io/badge/status-in_development-ef4444?style=flat-square" alt="In development"></a>
  <a href="#run-from-source"><img src="https://img.shields.io/badge/platform-Windows_x64-64748b?style=flat-square" alt="Windows x64"></a>
  <a href="./pi-app/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="MIT license"></a>
  <p><a href="#run-from-source">Get started</a> · <a href="./assets/demo/v7/week.pdf">Sample PDF</a> · <a href="./assets/demo/v7/week.md">Sample Markdown</a> · <a href="./pi-app/README.md">中文使用指南</a></p>
</div>

**SleepClaw is a local-first sleep journal for Windows.** Start with how you felt when you woke up. Add Apple Health records if you have them, see what happened overnight, and pick one thing to try tonight. The next morning, SleepClaw asks how it went.

<table>
  <tr>
    <td align="center" width="33%" valign="top">
      <a href="./assets/demo/v7/home.png"><img src="./assets/demo/v7/home.png" width="100%" alt="The home screen asks how you slept and offers four feelings or a written answer"></a>
      <br><b>How you woke up</b>
    </td>
    <td align="center" width="33%" valign="top">
      <a href="./assets/demo/v7/night.png"><img src="./assets/demo/v7/night.png" width="100%" alt="Dark mode showing seven hours of sleep, a sleep stage chart and a suggestion for tonight"></a>
      <br><b>One night</b>
    </td>
    <td align="center" width="33%" valign="top">
      <a href="./assets/demo/v7/week.png"><img src="./assets/demo/v7/week.png" width="100%" alt="A seven-night report compares earlier and later bedtimes"></a>
      <br><b>A week in context</b>
    </td>
  </tr>
</table>

The screenshots and exports come from the Windows app using synthetic records and example commentary. SleepClaw supports English and Chinese, light and dark themes, and system defaults.

## Run from source

Use Windows x64, PowerShell 7, Git, Node.js 24.13 or newer, and npm.

```powershell
git clone https://github.com/okht/sleepclaw.git
Set-Location sleepclaw/pi-app
npm ci
npm start
```

The first run downloads the HarmonyOS Sans fonts and prepares the Pi runtime. The [desktop guide](./pi-app/README.md) covers offline font setup, local storage, and packaging. Once set up, you can record nights, import files, get local summaries, and export reports offline. No account or wearable is required.

## Your first night

1. **Choose how you feel.** Pick a feeling or use the pen to write your own answer.
2. **Add a record or choose Not now.** On your iPhone, open Health, tap your profile picture, and choose **Export All Health Data**. Transfer the ZIP to your computer and drag it into SleepClaw. You can also import the extracted `export.xml`.
3. **Confirm the sleep period.** If multiple sources cover the same night, SleepClaw prefers the watch. Use **Pick another** to switch devices, select a nap, or enter the times yourself.
4. **Answer up to three questions.** You can skip any question or go straight to the result. SleepClaw saves your progress. Open **Evidence** to review the source data and correct answers.
5. **Try one change.** Save the suggestion under **Try tonight** or request another. The next morning, tell SleepClaw if it helped, made no difference, or you didn't try it.

## Reports

Open the calendar to see [Past nights](./assets/demo/v7/past.png), then choose **Make a report**. Select a single night, the last 7 or 30 nights, the current month, or individual nights. Use **Export** to save an A4 PDF or a Markdown file.

In the sample week, five nights have sleep stages, one has only time in bed, and one has only a journal entry. The **6 h 52 min** average uses the five nights with sleep measurements. You can see the other two entries in the diary and check which sources contributed to each result.

<table>
  <tr>
    <td width="33%" align="center" valign="top"><a href="./assets/demo/v7/week.pdf"><img width="100%" src="./assets/demo/v7/week-page-1.png" alt="Report page one shows the week and three observations"></a><br><b>Overview</b></td>
    <td width="33%" align="center" valign="top"><a href="./assets/demo/v7/week.pdf"><img width="100%" src="./assets/demo/v7/week-page-2.png" alt="Page two compares sleep stages, averages and morning feelings"></a><br><b>Comparisons</b></td>
    <td width="33%" align="center" valign="top"><a href="./assets/demo/v7/week.pdf"><img width="100%" src="./assets/demo/v7/week-page-3.png" alt="Page three lists each night, its sources and what to try next"></a><br><b>Night by night</b></td>
  </tr>
</table>

[Open the three-page PDF](./assets/demo/v7/week.pdf) or [read the Markdown export](./assets/demo/v7/week.md).

SleepClaw calculates durations and comparisons locally. It keeps gaps visible and distinguishes device estimates from what you remember. If the underlying records change, the app flags the saved report. Rewriting it creates a new version.

## Optional AI

Open the gear in the title bar to reach **Settings**. Sign in with ChatGPT through Pi or use **Other options** to configure an API key for OpenAI, Anthropic, or a compatible service. Account access and model availability vary by provider.

With a model connected, you can ask about a specific interval, such as *What did my watch record between 02:00 and 02:30?* Pi handles model calls and sessions. The app checks report text against calculated values. If the model is unavailable or its response fails validation, the local results remain available.

## Privacy and storage

- **Local files.** SleepClaw reads Apple Health exports on your computer. The original archive stays on your device. Desktop data defaults to `%USERPROFILE%\.sleepclaw-pi`. Set `SLEEPCLAW_HOME` to use a separate folder.
- **Credentials and health data.** Electron safeStorage protects desktop API keys and ChatGPT credentials. The SQLite database, backups, and exported reports can contain unencrypted health information.
- **Connected services.** Relevant records, answers, tool results, and conversation context can go to the configured model provider. The host plugin shares tool results with the host assistant.
- **Backups and deletion.** The app keeps up to seven daily backups. You have six seconds to undo deletion of a night or report. Deleting a night leaves shared imports, your profile, saved report snapshots, backups, and exported files in place.
- **Sync.** Imports are manual. The app has no automatic health sync or telemetry.

## Development

Run these commands in `pi-app/` after installing dependencies.

```powershell
npm run typecheck
npm test
npm run make
npm run smoke
npm run verify:desktop
```

`npm run make` produces the runnable directory at `out/SleepClaw-win32-x64/` and the unsigned installer at `out/make/squirrel.windows/x64/SleepClaw-Setup.exe`. The smoke and desktop checks use isolated profiles, synthetic records, and a local model fixture.

The [desktop and CLI](./pi-app/README.md) share the same sleep calculations. Use separate data folders if you run both at once. For Codex or Claude Code, run `npm run plugin:build` in `pi-app/` and follow the [plugin setup guide](./plugins/sleepclaw/README.md). The plugin uses its host's model and a separate data store by default.

- [Desktop design and interaction guide v7.6](./docs/redesign-v7/README.md) (the app currently implements v7.4.1)
- [How report metrics are calculated](./docs/redesign-v7/05-report.md)
- [Shared tools and plugin architecture](./docs/architecture/sleep-tools-plugin.md)

## Status

SleepClaw is in development. The desktop flows have been tested with synthetic data. Real provider sign-in, clean Windows installation, and usability with real users still need validation. The app has no clinical validation and provides no diagnosis or treatment advice.

Issues and pull requests are welcome. Please use synthetic examples and remove personal details, health exports, and credentials before sharing anything.

## License

The [desktop app](./pi-app/LICENSE) and [host plugin](./plugins/sleepclaw/LICENSE) use the MIT license. See the [third-party notices](./pi-app/NOTICE.md) for fonts, dependencies, and design assets.
