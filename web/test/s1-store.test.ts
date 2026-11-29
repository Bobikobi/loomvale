import { afterEach, expect, it, vi } from 'vitest';
import { s1Keys } from '@game/schema/s1';
import { handleS1 } from '../src/s1/handler';
import { expireLegacyReports, upstashStore } from '../src/s1/store';

const ENV = { KV_REST_API_URL: 'https://redis.example', KV_REST_API_TOKEN: 'test' };
const ID = 'core/berry';
const DAY_MS = 24 * 3600 * 1000;
const NOW = Date.parse('2026-11-29T12:00:00Z');
const base64 = (value: string) => Buffer.from(value).toString('base64');

afterEach(() => vi.unstubAllGlobals());

function reportStore() {
  const scores = new Map<string, number>();
  let deadline = Infinity;
  vi.stubGlobal('fetch', async (_url: string, request: RequestInit) => {
    const commands = JSON.parse(request.body as string) as [string, string, string | number, string | number][];
    return Response.json(commands.map(([command, , first, second]) => {
      switch (command) {
        case 'incr':
        case 'expire':
          break;
        case 'zremrangebyscore':
          for (const [member, score] of scores) if (score <= Number(second)) scores.delete(member);
          if (scores.size === 0) deadline = Infinity;
          break;
        case 'zadd':
          scores.set(String(second), Number(first));
          break;
        case 'zremrangebyrank': {
          const ordered = [...scores].sort(([a, aScore], [b, bScore]) => aScore - bScore || Buffer.compare(Buffer.from(a), Buffer.from(b)));
          const end = ordered.length + Number(second);
          for (const [member] of ordered.slice(Number(first), Math.max(0, end + 1))) scores.delete(member);
          break;
        }
        case 'pexpireat':
          if (second === 'NX' && deadline === Infinity) deadline = Number(first);
          if (second === 'GT' && Number(first) > deadline) deadline = Number(first);
          break;
        default:
          throw new Error(`Unexpected Redis command ${command}`);
      }
      return { result: 1 };
    }));
  });
  const store = upstashStore(ENV)!;
  return {
    push: (text: string, now: number) => handleS1(store, {
      endpoint: 'report', method: 'POST', body: JSON.stringify({ id: ID, text }),
      ip: '127.0.0.1', origin: null, self: 'https://loomvale.test', now: new Date(now),
    }),
    liveReports: (now: number) => now >= deadline ? [] : [...scores]
      .filter(([, score]) => score > now)
      .map(([member]) => member.slice(member.indexOf(':') + 1)),
  };
}

it('expires each report at 90 days even when the same record has a newer report', async () => {
  const store = reportStore();
  const text = '  looks wrong 🫐\n';
  await store.push(text, NOW);
  expect(store.liveReports(NOW)).toEqual([text]);
  await store.push('newer', NOW + DAY_MS);
  await store.push('older request completed late', NOW);
  expect(store.liveReports(NOW + 90 * DAY_MS - 1)).toEqual([text, 'newer', 'older request completed late']);
  expect(store.liveReports(NOW + 90 * DAY_MS + 1000)).toEqual(['newer']);
  expect(store.liveReports(NOW + 91 * DAY_MS)).toEqual([]);
});

it('keeps the newest 50 after 51 writes with the same expiry score', async () => {
  const store = reportStore();
  for (let i = 0; i < 51; i++) await store.push(`n${i}`, NOW);
  expect(store.liveReports(NOW)).toEqual(Array.from({ length: 50 }, (_, i) => `n${i + 1}`));
});

it('writes each report in one pipeline and preserves duplicate text', async () => {
  const fetcher = vi.fn(async (_url: string, request: RequestInit) => {
    const commands = JSON.parse(request.body as string) as unknown[][];
    return Response.json(commands.map(() => ({ result: 1 })));
  });
  vi.stubGlobal('fetch', fetcher);
  const text = '  a report 🫐\n';
  const expiresAt = Date.parse('2027-02-27T12:00:00Z');
  const store = upstashStore(ENV)!;
  await store.pushReport(ID, text, expiresAt);
  await store.pushReport(ID, text, expiresAt);

  const key = s1Keys.reportExpiries(ID);
  const members = fetcher.mock.calls.map(([url, request]) => {
    expect(url).toBe(`${ENV.KV_REST_API_URL}/pipeline`);
    const commands = JSON.parse(request.body as string);
    expect(commands).toEqual([
      ['zremrangebyscore', key, '-inf', NOW],
      ['zadd', key, expiresAt, expect.any(String)],
      ['zremrangebyrank', key, 0, -51],
      ['pexpireat', key, expiresAt, 'NX'],
      ['pexpireat', key, expiresAt, 'GT'],
    ]);
    const member = commands[1][3] as string;
    expect(member.slice(member.indexOf(':') + 1)).toBe(text);
    return member;
  });
  expect(members).toHaveLength(2);
  expect(members[1]! > members[0]!).toBe(true);
});

it('arms every scanned legacy list with the same cutover deadline, without extending its TTL', async () => {
  const one = s1Keys.reports(ID);
  const two = s1Keys.reports('core/another');
  const fetcher = vi.fn<(url: string, request: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({ result: [base64('123'), [base64(one)]] }))
    .mockResolvedValueOnce(Response.json([{ result: 1 }]))
    .mockResolvedValueOnce(Response.json({ result: [base64('0'), [base64(two)]] }))
    .mockResolvedValueOnce(Response.json([{ result: 1 }]));
  vi.stubGlobal('fetch', fetcher);
  await expireLegacyReports(new Date('2026-11-29T12:00:00Z'), ENV);
  const deadline = Date.parse('2027-02-27T12:00:00Z');
  expect(fetcher.mock.calls.map(([, request]) => JSON.parse(request.body as string))).toEqual([
    ['scan', '0', 'match', s1Keys.reports('*'), 'count', 100, 'type', 'list'],
    [['pexpireat', one, deadline, 'LT']],
    ['scan', '123', 'match', s1Keys.reports('*'), 'count', 100, 'type', 'list'],
    [['pexpireat', two, deadline, 'LT']],
  ]);
});
