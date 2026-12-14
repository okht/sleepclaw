import React, { useEffect, useState } from 'react';
import type { SleepReport, NightRow } from '../shared/night';
import { copy, msg } from './i18n';
import { rangeText } from '../domain/report-format';
import { Cover, Conclusions, Averages, Tried, Next, Diary, Sources, Single } from './screens/Report';
import { FeelingPlot, WeekChart } from './components/ReportCharts';

function chunks<T>(values: T[], count: number) {
  const size = Math.ceil(values.length / Math.ceil(values.length / count));
  return Array.from({ length: Math.ceil(values.length / size) }, (_, i) => values.slice(i * size, (i + 1) * size));
}
export function ReportPrint({ report: r }: { report: SleepReport }) {
  const f = r.facts,
    one = f.nights.length === 1;
  const cover = (
    <>
      <Cover facts={f} print />
      <Conclusions report={r} />
    </>
  );
  const close = <Sources report={r} print />;
  const pages: React.ReactNode[] = [];
  if (!f.averages.nightsWithTimes) {
    // With only personal notes, an otherwise empty chart page would be misleading.
    const sets = chunks<NightRow>(f.nights, 10);
    for (const [index, rows] of sets.entries())
      pages.push(
        <>
          {index === 0 && cover}
          {one ? <Single facts={f} /> : <Diary facts={f} rows={rows} print />}
          {index === sets.length - 1 && (
            <>
              <Tried facts={f} />
              <Next report={r} />
              {close}
            </>
          )}
        </>
      );
  } else if (one) {
    pages.push(
      cover,
      <>
        <Single facts={f} />
        <Next report={r} />
        {close}
      </>
    );
  } else {
    pages.push(
      <>
        {cover}
        {!r.writing && <Averages facts={f} />}
      </>
    );
    pages.push(
      <>
        <WeekChart facts={f} print />
        {r.writing && <Averages facts={f} />}
        <div className="print-columns">
          <FeelingPlot facts={f} />
          <Tried facts={f} />
        </div>
      </>
    );
    const sets = chunks<NightRow>(f.nights, 14);
    for (const [index, rows] of sets.entries())
      pages.push(
        <>
          {index === 0 && <Next report={r} />}
          <Diary facts={f} rows={rows} print />
          {index === sets.length - 1 && close}
        </>
      );
  }
  return (
    <div className="app print-root" lang={r.language} data-theme="light">
      {pages.map((page, i) => (
        <section
          key={i}
          className={'sheet sheet-' + (i + 1) + (one ? ' single' : '') + (f.nights.length > 12 ? ' many' : '')}
        >
          <div className="sheet-body">{page}</div>
          <footer>
            <span>{msg(copy[r.language].report.pdfFooter, { range: rangeText(f.range, r.language) })}</span>
            <span>
              {i + 1} / {pages.length}
            </span>
          </footer>
        </section>
      ))}
    </div>
  );
}
export function PrintWindow({ id }: { id: string }) {
  const [report, setReport] = useState<SleepReport>();
  useEffect(() => {
    void window.sleepclaw.request('printData', { id }).then(v => setReport(v as SleepReport));
  }, [id]);
  useEffect(() => {
    if (!report) return;
    let active = true;
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    void (async () => {
      await frame();
      await document.fonts.ready;
      await frame();
      if (!active) return;
      for (const body of document.querySelectorAll<HTMLElement>('.sheet-body')) {
        const footer = body.parentElement!.querySelector('footer')!;
        const available = footer.getBoundingClientRect().top - body.getBoundingClientRect().top - 28;
        const height = body.getBoundingClientRect().height;
        if (available > 0 && height > available) body.style.zoom = String(available / height);
      }
      await frame();
      if (active) void window.sleepclaw.request('printReady', { id });
    })();
    return () => {
      active = false;
    };
  }, [report, id]);
  return report ? <ReportPrint report={report} /> : null;
}
