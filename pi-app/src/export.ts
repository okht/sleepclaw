import { basename, dirname, extname } from 'node:path';
import { writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { renderReportMarkdown } from './domain/report-format';
import type { SleepReport } from './shared/night';

export type ExportStatus = { status: 'saved'; folder: string } | { status: 'cancelled' | 'failed' };
export function exportFormat(path: string) {
  switch (extname(path).toLowerCase()) {
    case '.pdf':
      return 'pdf';
    case '.md':
    case '.markdown':
      return 'md';
    default:
      throw new Error('EXPORT_FAILED');
  }
}
export async function saveReportFile(
  report: SleepReport,
  path: string | undefined,
  pdf: () => Promise<Buffer>,
  write = writeFile
): Promise<ExportStatus> {
  if (!path) return { status: 'cancelled' };
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    const bytes =
      exportFormat(path) === 'pdf' ? await pdf() : renderReportMarkdown(report.facts, report.writing, report);
    await write(temp, bytes, { flag: 'wx', mode: 0o600 });
    await rename(temp, path);
    return { status: 'saved', folder: basename(dirname(path)) || dirname(path) };
  } catch {
    await rm(temp, { force: true }).catch(() => {});
    return { status: 'failed' };
  }
}
