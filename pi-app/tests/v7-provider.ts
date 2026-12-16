import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

/** Loopback counterpart for Pi's real OpenAI streaming transport. Synthetic data only. */
export async function fixtureProvider() {
  const key = 'test-only-sleepclaw-v7';
  const model = 'fixture-model';
  const calls: string[] = [];
  let bad = false,
    status = 200,
    wrong = false,
    latency = 0;
  const server = createServer(async (request, response) => {
    try {
      if (
        request.method !== 'POST' ||
        request.url !== '/v1/chat/completions' ||
        request.headers.authorization !== 'Bearer ' + key
      )
        throw Error();
      let raw = '';
      for await (const chunk of request) raw += chunk.toString('utf8');
      if (
        raw.length > 500000 ||
        /HealthData|HKCategoryType|synthetic\.xml|sleepclaw\.sqlite/.test(raw) ||
        raw.includes(key)
      )
        throw Error();
      const body = JSON.parse(raw);
      if (!body.stream || body.model !== model || !Array.isArray(body.messages)) throw Error();
      if (status !== 200) {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: { message: 'Unauthorized' } }));
        return;
      }
      let tool = false;
      const last = body.messages.at(-1);
      let content: unknown;
      if (body.tools?.length) {
        if (body.tools.length !== 1 || body.tools[0].function.name !== 'sleepclaw_connection_test') throw Error();
        calls.push('connection');
        if (last.role === 'tool') content = last.content;
        else tool = true;
      } else if (raw.includes('Ask one specific sleep follow-up')) {
        calls.push('question');
        content = JSON.stringify({
          topic: 'night_noise',
          scope: 'sleep',
          text: '夜里醒来时，听到了什么？',
          options: ['车声', '说话声', '没听到', '记不清'],
          multi: false,
        });
      } else if (raw.includes('Write a short everyday explanation')) {
        calls.push('night');
        content = JSON.stringify({
          summary: '你说醒来有点累。',
          interpretation: '你提到的声音，可能让你不容易重新入睡。',
          action: '睡前关上临街那扇窗',
        });
      } else if (raw.includes('Write only the narrative of a sleep report')) {
        calls.push('report');
        content = JSON.stringify({
          headline: '醒来还有点累。',
          subline: wrong ? '这晚睡了 99 小时。' : '这份报告记录了 1 晚。',
          findings: [{ title: '醒来感觉', text: '你说醒来有点累。' }],
          next: [{ title: '睡前把手机放到卧室外', tryTonight: true }],
        });
        wrong = false;
      } else if (raw.includes('Answer only the last question')) {
        calls.push('chat');
        content = '可以把明早醒来时的感觉记下来。';
      } else throw Error();
      if (latency) await delay(latency);
      if (response.destroyed) return;
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      function frame(delta: unknown, reason: string | null) {
        response.write(
          'data: ' +
            JSON.stringify({
              id: 'test',
              object: 'chat.completion.chunk',
              created: 1,
              model,
              choices: [{ index: 0, delta, finish_reason: reason }],
            }) +
            '\n\n'
        );
      }
      frame(
        tool
          ? {
              role: 'assistant',
              tool_calls: [
                {
                  index: 0,
                  id: 'test-1',
                  type: 'function',
                  function: { name: 'sleepclaw_connection_test', arguments: '{}' },
                },
              ],
            }
          : { role: 'assistant', content },
        null
      );
      frame({}, tool ? 'tool_calls' : 'stop');
      response.end('data: [DONE]\n\n');
    } catch {
      bad = true;
      if (!response.headersSent) response.writeHead(400);
      response.end('Fixture request rejected.');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('FIXTURE_PORT');
  return {
    config: {
      provider: 'custom',
      protocol: 'openai-completions',
      model,
      apiKey: key,
      baseUrl: 'http://127.0.0.1:' + addr.port + '/v1',
    },
    calls,
    invalid: () => bad,
    fail: (code: number) => {
      status = code;
    },
    slow: (ms: number) => {
      latency = ms;
    },
    wrongOnce: () => {
      wrong = true;
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}
