import { latestBackup, resetData, restoreBackup } from './domain/backup';
import type { AppSnapshot } from './shared/types';
import { SleepApp } from './controller';
import type { AppEvent } from './shared/types';
import type { Credential } from '@earendil-works/pi-ai';
import { randomUUID } from 'node:crypto';
type Port = {
  on(
    event: 'message',
    listener: (event: {
      data: { id: string; method: string; params?: Record<string, unknown>; credentialAckId?: string; ok?: boolean };
    }) => void
  ): void;
  postMessage(value: unknown): void;
};
const port = (process as NodeJS.Process & { parentPort?: Port }).parentPort;
if (!port) throw new Error('Worker requires an Electron utility process');
let app: SleepApp | undefined;
let recovery: AppSnapshot | undefined;
let boot: Record<string, unknown> | undefined;
const credentialWrites = new Map<string, { resolve(): void; reject(error: Error): void; timer: NodeJS.Timeout }>();
function persistCredential(credential?: Credential): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = randomUUID();
    const timer = setTimeout(() => {
      credentialWrites.delete(id);
      reject(new Error('CREDENTIAL_STORAGE_UNAVAILABLE'));
    }, 10_000);
    credentialWrites.set(id, { resolve, reject, timer });
    port!.postMessage({ credentialUpdate: { id, credential } });
  });
}
port.on('message', async ({ data }) => {
  if (data.credentialAckId) {
    const item = credentialWrites.get(data.credentialAckId);
    if (item) {
      clearTimeout(item.timer);
      credentialWrites.delete(data.credentialAckId);
      data.ok ? item.resolve() : item.reject(new Error('CREDENTIAL_STORAGE_UNAVAILABLE'));
    }
    return;
  }
  try {
    if (data.method === 'boot') boot = data.params;
    const repairing = recovery && ['restoreBackup', 'resetData'].includes(data.method);
    if (boot && (data.method === 'boot' || repairing)) {
      const home = String(boot.home),
        language = boot.language === 'en' ? 'en' : 'zh';
      if (repairing) {
        if (data.method === 'restoreBackup') restoreBackup(home);
        else resetData(home);
      }
      try {
        app = new SleepApp(home, (event: AppEvent) => port.postMessage({ event }), { desktop: true, language });
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'DATA_BROKEN') throw error;
        recovery = {
          language,
          recovery: { backupAt: latestBackup(home)?.backupAt },
          configured: false,
          busy: false,
          messages: [],
          investigations: [],
          imports: [],
          candidates: [],
          reports: [],
          facts: [],
          feedback: [],
        };
        port.postMessage({ id: data.id, value: recovery });
        return;
      }
      app.setCredential(boot.apiKey as string | undefined);
      await app.initializeSubscription({
        credential: boot.subscriptionCredential as Credential | undefined,
        persist: persistCredential,
        browser: url => port.postMessage({ subscriptionBrowser: url }),
      });
      recovery = undefined;
      boot = undefined;
      port.postMessage({ id: data.id, value: app.snapshot() });
      return;
    }
    if (recovery && (data.method === 'state' || data.method === 'close')) {
      port.postMessage({ id: data.id, value: recovery });
      return;
    }
    if (!app) throw new Error('NOT_READY');
    const value = data.method === 'close' ? await app.close() : await app.request(data.method, data.params);
    port.postMessage({ id: data.id, value });
  } catch (error) {
    port.postMessage({
      id: data.id,
      error: error instanceof Error && /^[A-Z_]+$/.test(error.message) ? error.message : 'REQUEST_FAILED',
    });
  }
});
