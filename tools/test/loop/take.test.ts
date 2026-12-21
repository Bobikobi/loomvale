/**
 * "I take this" on a task issue (public #727, stage 2, item 1): who gets the task, what is answered, and that a second run posts nothing.
 */
import { describe, expect, it } from 'vitest';
import type { LoopClient } from '../../src/loop/github';
import { answeredMark, closesIssue, currentTake, isTakeComment, planTakes, ranOutMark, runTakes, takeMark, takesOf, trustedPush, type TaskView } from '../../src/loop/take';
import type { Comment } from '../../src/loop/types';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-01T12:00:00Z');
const at = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

let next = 1;
const person = (login: string, body: string, when = T0): Comment => ({ id: next++, body, user: { login, type: 'User' }, created_at: at(when) });
const bot = (body: string): Comment => ({ id: next++, body, user: { login: 'github-actions[bot]', type: 'Bot' }, created_at: at(T0) });
const task = (number: number, comments: Comment[], pushedAt: string | null = null): TaskView => ({ number, comments, pushedAt });

/** What the loop would add to an issue after one run: its notes as bot comments. */
const apply = (view: TaskView, notes: { issue: number; body: string }[]): TaskView => ({ ...view, comments: [...view.comments, ...notes.filter((n) => n.issue === view.number).map((n) => bot(n.body))] });

describe('what counts as a take', () => {
  it.each([['I take this'], ['i take this.'], ['  I TAKE THIS!\n'], ['I take this!!']])('%j is a take', (body) => expect(isTakeComment(body)).toBe(true));
  it.each([['> I take this'], ['I take this, if nobody minds'], ['can I take this?'], ['I take this one and that one'], ['']])('%j is not', (body) => expect(isTakeComment(body)).toBe(false));
});

describe('taking a free task', () => {
  it('the first "I take this" gets one note with a marker and the end date, and the second run posts nothing', () => {
    const c = person('ada-l', 'I take this');
    const t = task(5, [c]);
    const notes = planTakes([t], T0 + DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body.startsWith(takeMark({ issue: 5, comment: c.id, login: 'ada-l', at: at(T0) }))).toBe(true);
    expect(notes[0]!.body).toContain('**ada-l** takes this task (since 2026-12-01)');
    expect(notes[0]!.body).toContain('runs until 2026-12-08');
    expect(planTakes([apply(t, notes)], T0 + 2 * DAY)).toEqual([]);
  });
  it('the note writes no @, so nobody is pinged, and the marker reads back as the take', () => {
    const c = person('ada-l', 'I take this');
    const [note] = planTakes([task(5, [c])], T0);
    expect(note!.body).not.toContain('@');
    expect(currentTake(5, [bot(note!.body)])).toEqual({ issue: 5, comment: c.id, login: 'ada-l', at: at(T0) });
  });
  it('a comment that is not the phrase, or comes from a bot, takes nothing', () => {
    expect(planTakes([task(5, [person('a', 'I take this one'), person('b', '> I take this'), bot('I take this')])], T0)).toEqual([]);
  });
  it('a bad login in the comment takes nothing', () => {
    expect(planTakes([task(5, [person('x y', 'I take this'), person('-bad', 'I take this')])], T0)).toEqual([]);
  });
});

describe('a held task', () => {
  const held = (): TaskView => {
    const first = task(5, [person('ada-l', 'I take this')]);
    return apply(first, planTakes([first], T0));
  };
  it('a second person is told it is taken, once, with who and until when', () => {
    const t = held();
    const later = { ...t, comments: [...t.comments, person('bo', 'I take this', T0 + DAY)] };
    const notes = planTakes([later], T0 + 2 * DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('taken by **ada-l** until 2026-12-08');
    expect(notes[0]!.body).toContain(answeredMark(5, later.comments.at(-1)!.id));
    expect(planTakes([apply(later, notes)], T0 + 3 * DAY)).toEqual([]);
  });
  it('the holder who writes it again is told they already hold it, and keeps the task', () => {
    const t = held();
    const later = { ...t, comments: [...t.comments, person('Ada-L', 'I take this', T0 + DAY)] };
    const notes = planTakes([later], T0 + 2 * DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('you already hold this task');
    expect(takesOf(5, apply(later, notes).comments)).toHaveLength(1);
  });
  it('a person cannot write the loop\'s marker: only a bot comment is a note', () => {
    const forged = person('mallory', `${takeMark({ issue: 5, comment: 99, login: 'mallory', at: at(T0) })}\nfake`);
    expect(takesOf(5, [forged])).toEqual([]);
    const t = held();
    const later = { ...t, comments: [forged, ...t.comments, person('bo', 'I take this', T0 + DAY)] };
    expect(planTakes([later], T0 + 2 * DAY)[0]!.body).toContain('taken by **ada-l**');
  });
  it('a marker of another issue in a bot comment is not this issue\'s take', () => {
    const other = bot(`${takeMark({ issue: 6, comment: 1, login: 'ada-l', at: at(T0) })}\nx`);
    expect(takesOf(5, [other])).toEqual([]);
  });
  it('a linked pull request\'s commit renews it: after eight days it still holds, so a new comment is still told it is taken', () => {
    const t = { ...held(), pushedAt: at(T0 + 6 * DAY) };
    const later = { ...t, comments: [...t.comments, person('bo', 'I take this', T0 + 7 * DAY)] };
    const notes = planTakes([later], T0 + 8 * DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('taken by **ada-l** until 2026-12-14');
  });
});

describe('a task that runs out', () => {
  const taken = (): TaskView => {
    const first = task(5, [person('ada-l', 'I take this')]);
    return apply(first, planTakes([first], T0));
  };
  it('says "back in the pool" once after seven days', () => {
    const t = taken();
    const notes = planTakes([t], T0 + 8 * DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain(ranOutMark({ issue: 5, comment: t.comments[0]!.id }));
    expect(notes[0]!.body).toContain('back in the pool');
    expect(planTakes([apply(t, notes)], T0 + 9 * DAY)).toEqual([]);
  });
  it('the next "I take this" takes it, after the note that it ran out, in one run', () => {
    const t = taken();
    const later = { ...t, comments: [...t.comments, person('bo', 'I take this', T0 + 7 * DAY + 3_600_000)] };
    const notes = planTakes([later], T0 + 8 * DAY);
    expect(notes).toHaveLength(2);
    expect(notes[0]!.body.startsWith(ranOutMark({ issue: 5, comment: t.comments[0]!.id }))).toBe(true);
    expect(notes[1]!.body.startsWith('<!-- loomvale-take:5:')).toBe(true);
    expect(notes[1]!.body).toContain('**bo** takes this task');
  });
  it('a comment older than seven days takes nothing and says so', () => {
    const t = task(5, [person('bo', 'I take this', T0)]);
    const notes = planTakes([t], T0 + 8 * DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('more than seven days old');
    expect(takesOf(5, apply(t, notes).comments)).toEqual([]);
  });
});

describe('three at a time', () => {
  it('an account that holds three is told so on the fourth, and holds none of it', () => {
    const tasks = [1, 2, 3, 4].map((n) => task(n, [person('ada-l', 'I take this', T0 + n)]));
    const notes = planTakes(tasks, T0 + DAY);
    expect(notes.map((n) => n.issue)).toEqual([1, 2, 3, 4]);
    expect(notes[3]!.body).toContain('already holds 3 tasks');
    expect(notes[3]!.body).not.toContain('<!-- loomvale-take:');
  });
  it('tasks held from before count, and a task that ran out does not', () => {
    const build = (n: number, when: number): TaskView => {
      const v = task(n, [person('ada-l', 'I take this', when)]);
      return apply(v, planTakes([v], when));
    };
    const three = [build(1, T0), build(2, T0), build(3, T0)];
    const fourth = task(4, [person('ada-l', 'I take this', T0 + 8 * DAY - 1000)]);
    // day 8: all three ran out, so the fourth is free to take
    const day8 = planTakes([...three, fourth], T0 + 8 * DAY).filter((n) => n.issue === 4);
    expect(day8[0]!.body).toContain('takes this task');
    // day 2: all three still held
    const day2 = planTakes([...three, task(4, [person('ada-l', 'I take this', T0 + DAY)])], T0 + 2 * DAY).filter((n) => n.issue === 4);
    expect(day2[0]!.body).toContain('already holds 3 tasks');
  });
});

describe('which pull request is work on the task', () => {
  it.each([
    ['Closes #12', 12, true],
    ['This fixes #12.', 12, true],
    ['resolved: #12', 12, true],
    ['Closes #123', 12, false],
    ['See #12', 12, false],
    ['Related to #12, closes #3', 12, false],
    [null, 12, false],
  ])('%j for #%i is %s', (body, issue, expected) => expect(closesIssue(body, issue)).toBe(expected));
});

class FakeGitHub implements LoopClient {
  readonly dryRun = false;
  readonly posted: { path: string; body: string }[] = [];
  constructor(
    private readonly issues: { number: number; pull_request?: unknown }[],
    readonly comments: Record<number, Comment[]>,
    private readonly pulls: { number: number; user: string; body: string | null; sha: string; commit: string; updated: string }[] = [],
  ) {}
  async get<T>(path: string): Promise<T> {
    const m = /\/commits\/(\w+)$/.exec(path);
    const pr = this.pulls.find((p) => p.sha === m?.[1]);
    if (pr) return { commit: { committer: { date: pr.commit } } } as T;
    throw new Error(`Unexpected GET ${path}`);
  }
  async list<T>(path: string): Promise<T[]> {
    if (path.includes('/issues?state=open&labels=task')) return this.issues.map((i) => ({ ...i, title: 't', body: null, labels: [], user: { login: 'x' } })) as T[];
    if (path.includes('/pulls?state=open')) {
      return this.pulls.map((p) => ({ number: p.number, state: 'open', body: p.body, user: { login: p.user }, created_at: '2026-12-01T00:00:00Z', updated_at: p.updated, head: { sha: p.sha } })) as T[];
    }
    const m = /issues\/(\d+)\/comments/.exec(path);
    if (m) return (this.comments[Number(m[1])] ?? []) as T[];
    throw new Error(`Unexpected LIST ${path}`);
  }
  async write<T>(method: string, path: string, body: unknown): Promise<T | undefined> {
    if (method !== 'POST') throw new Error(`Unexpected ${method}`);
    const text = (body as { body: string }).body;
    this.posted.push({ path, body: text });
    const issue = Number(/issues\/(\d+)\/comments/.exec(path)![1]);
    this.comments[issue] = [...(this.comments[issue] ?? []), bot(text)];
    // GitHub answers a posted comment with the comment; only a refusal (a 403) comes back empty
    return {} as T;
  }
}

describe('one answer to a person, and the cap goes to whoever asked first', () => {
  it('many "I take this" comments by one person on a held task get one note, and the next run posts nothing', () => {
    const first = task(5, [person('ada-l', 'I take this')]);
    const held = apply(first, planTakes([first], T0));
    const spam = { ...held, comments: [...held.comments, ...[1, 2, 3, 4].map((i) => person('bo', 'I take this', T0 + i * 60_000))] };
    const notes = planTakes([spam], T0 + DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('taken');
    // the first comment is answered by the note's own marker, the other three by marker lines inside the same note
    expect(notes[0]!.body.match(/loomvale-take-answered/g)).toHaveLength(4);
    expect(planTakes([apply(spam, notes)], T0 + 2 * DAY)).toEqual([]);
  });
  it('a person who asks twice for a free task takes it once, and the second comment is answered inside the take note', () => {
    const t = task(5, [person('ada-l', 'I take this'), person('ada-l', 'I take this!', T0 + 60_000)]);
    const notes = planTakes([t], T0 + DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body.startsWith('<!-- loomvale-take:5:')).toBe(true);
    expect(planTakes([apply(t, notes)], T0 + 2 * DAY)).toEqual([]);
  });
  it('two people each get their own answer on one task', () => {
    const first = task(5, [person('ada-l', 'I take this')]);
    const held = apply(first, planTakes([first], T0));
    const both = { ...held, comments: [...held.comments, person('bo', 'I take this', T0 + 60_000), person('cy', 'I take this', T0 + 120_000), person('bo', 'I take this', T0 + 180_000)] };
    expect(planTakes([both], T0 + DAY)).toHaveLength(2);
  });
  it('the account cap is spent in the order the comments were written, not by task number', () => {
    const asked = (n: number, minutes: number): TaskView => task(n, [person('ada-l', 'I take this', T0 + minutes * 60_000)]);
    // she asked for task 4 first and task 1 last: she holds 4, 3 and 2, and is told she is full on task 1
    const notes = planTakes([asked(1, 30), asked(2, 20), asked(3, 10), asked(4, 0)], T0 + DAY);
    expect(notes.map((n) => [n.issue, n.body.startsWith('<!-- loomvale-take:')])).toEqual([[4, true], [3, true], [2, true], [1, false]]);
  });
  it('a ran-out note still comes first, then the new take, on the same task', () => {
    const first = task(5, [person('ada-l', 'I take this')]);
    const held = apply(first, planTakes([first], T0));
    const later = { ...held, comments: [...held.comments, person('bo', 'I take this', T0 + 8 * DAY)] };
    const notes = planTakes([later], T0 + 9 * DAY);
    expect(notes).toHaveLength(2);
    expect(notes[0]!.body.startsWith(ranOutMark(currentTake(5, held.comments)!))).toBe(true);
    expect(notes[1]!.body.startsWith('<!-- loomvale-take:5:')).toBe(true);
    expect(notes[1]!.body).toContain('**bo** takes this task');
  });
  it('a comment older than seven days takes nothing and says so', () => {
    const t = task(5, [person('bo', 'I take this', T0)]);
    const notes = planTakes([t], T0 + 8 * DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('more than seven days old');
    expect(takesOf(5, apply(t, notes).comments)).toEqual([]);
  });
});

describe('three at a time', () => {
  it('an account that holds three is told so on the fourth, and holds none of it', () => {
    const tasks = [1, 2, 3, 4].map((n) => task(n, [person('ada-l', 'I take this', T0 + n)]));
    const notes = planTakes(tasks, T0 + DAY);
    expect(notes.map((n) => n.issue)).toEqual([1, 2, 3, 4]);
    expect(notes[3]!.body).toContain('already holds 3 tasks');
    expect(notes[3]!.body).not.toContain('<!-- loomvale-take:');
  });
  it('tasks held from before count, and a task that ran out does not', () => {
    const build = (n: number, when: number): TaskView => {
      const v = task(n, [person('ada-l', 'I take this', when)]);
      return apply(v, planTakes([v], when));
    };
    const three = [build(1, T0), build(2, T0), build(3, T0)];
    const fourth = task(4, [person('ada-l', 'I take this', T0 + 8 * DAY - 1000)]);
    // day 8: all three ran out, so the fourth is free to take
    const day8 = planTakes([...three, fourth], T0 + 8 * DAY).filter((n) => n.issue === 4);
    expect(day8[0]!.body).toContain('takes this task');
    // day 2: all three still held
    const day2 = planTakes([...three, task(4, [person('ada-l', 'I take this', T0 + DAY)])], T0 + 2 * DAY).filter((n) => n.issue === 4);
    expect(day2[0]!.body).toContain('already holds 3 tasks');
  });
});

describe('which pull request is work on the task', () => {
  it.each([
    ['Closes #12', 12, true],
    ['This fixes #12.', 12, true],
    ['resolved: #12', 12, true],
    ['Closes #123', 12, false],
    ['See #12', 12, false],
    ['Related to #12, closes #3', 12, false],
    [null, 12, false],
  ])('%j for #%i is %s', (body, issue, expected) => expect(closesIssue(body, issue)).toBe(expected));
});

class FakeGitHub implements LoopClient {
  readonly dryRun = false;
  readonly posted: { path: string; body: string }[] = [];
  constructor(
    private readonly issues: { number: number; pull_request?: unknown }[],
    readonly comments: Record<number, Comment[]>,
    private readonly pulls: { number: number; user: string; body: string | null; sha: string; commit: string; updated: string }[] = [],
  ) {}
  async get<T>(path: string): Promise<T> {
    const m = /\/commits\/(\w+)$/.exec(path);
    const pr = this.pulls.find((p) => p.sha === m?.[1]);
    if (pr) return { commit: { committer: { date: pr.commit } } } as T;
    throw new Error(`Unexpected GET ${path}`);
  }
  async list<T>(path: string): Promise<T[]> {
    if (path.includes('/issues?state=open&labels=task')) return this.issues.map((i) => ({ ...i, title: 't', body: null, labels: [], user: { login: 'x' } })) as T[];
    if (path.includes('/pulls?state=open')) {
      return this.pulls.map((p) => ({ number: p.number, state: 'open', body: p.body, user: { login: p.user }, created_at: '2026-12-01T00:00:00Z', updated_at: p.updated, head: { sha: p.sha } })) as T[];
    }
    const m = /issues\/(\d+)\/comments/.exec(path);
    if (m) return (this.comments[Number(m[1])] ?? []) as T[];
    throw new Error(`Unexpected LIST ${path}`);
  }
  async write<T>(method: string, path: string, body: unknown): Promise<T | undefined> {
    if (method !== 'POST') throw new Error(`Unexpected ${method}`);
    const text = (body as { body: string }).body;
    this.posted.push({ path, body: text });
    const issue = Number(/issues\/(\d+)\/comments/.exec(path)![1]);
    this.comments[issue] = [...(this.comments[issue] ?? []), bot(text)];
    // GitHub answers a posted comment with the comment; only a refusal (a 403) comes back empty
    return {} as T;
  }
}

describe('one answer to a person, and the cap goes to whoever asked first', () => {
  it('many "I take this" comments by one person on a held task get one note, and the next run posts nothing', () => {
    const first = task(5, [person('ada-l', 'I take this')]);
    const held = apply(first, planTakes([first], T0));
    const spam = { ...held, comments: [...held.comments, ...[1, 2, 3, 4].map((i) => person('bo', 'I take this', T0 + i * 60_000))] };
    const notes = planTakes([spam], T0 + DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('taken');
    // the first comment is answered by the note's own marker, the other three by marker lines inside the same note
    expect(notes[0]!.body.match(/loomvale-take-answered/g)).toHaveLength(4);
    expect(planTakes([apply(spam, notes)], T0 + 2 * DAY)).toEqual([]);
  });
  it('a person who asks twice for a free task takes it once, and the second comment is answered inside the take note', () => {
    const t = task(5, [person('ada-l', 'I take this'), person('ada-l', 'I take this!', T0 + 60_000)]);
    const notes = planTakes([t], T0 + DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body.startsWith('<!-- loomvale-take:5:')).toBe(true);
    expect(planTakes([apply(t, notes)], T0 + 2 * DAY)).toEqual([]);
  });
  it('two people each get their own answer on one task', () => {
    const first = task(5, [person('ada-l', 'I take this')]);
    const held = apply(first, planTakes([first], T0));
    const both = { ...held, comments: [...held.comments, person('bo', 'I take this', T0 + 60_000), person('cy', 'I take this', T0 + 120_000), person('bo', 'I take this', T0 + 180_000)] };
    expect(planTakes([both], T0 + DAY)).toHaveLength(2);
  });
  it('the account cap is spent in the order the comments were written, not by task number', () => {
    const asked = (n: number, minutes: number): TaskView => task(n, [person('ada-l', 'I take this', T0 + minutes * 60_000)]);
    // she asked for task 4 first and task 1 last: she holds 4, 3 and 2, and is told she is full on task 1
    const notes = planTakes([asked(1, 30), asked(2, 20), asked(3, 10), asked(4, 0)], T0 + DAY);
    expect(notes.map((n) => [n.issue, n.body.startsWith('<!-- loomvale-take:')])).toEqual([[4, true], [3, true], [2, true], [1, false]]);
  });
  it('a ran-out note still comes first, then the new take, on the same task', () => {
    const first = task(5, [person('ada-l', 'I take this')]);
    const held = apply(first, planTakes([first], T0));
    const later = { ...held, comments: [...held.comments, person('bo', 'I take this', T0 + 8 * DAY)] };
    const notes = planTakes([later], T0 + 9 * DAY);
    expect(notes.map((n) => n.body.slice(0, 30))).toEqual([ranOutMark(currentTake(5, held.comments)!).slice(0, 30), '<!-- loomvale-take:5:' + notes[1]!.body.split(':')[2]!.slice(0, 0)].map((x, i) => (i === 0 ? x : notes[1]!.body.slice(0, 30))));
    expect(notes[1]!.body.startsWith('<!-- loomvale-take:5:')).toBe(true);
  });
});

describe('a note stays small and only the loop\'s own notes answer comments', () => {
  it('a hundred comments by one person are answered in notes of at most fifty, and the rest in the next run', () => {
    const first = task(5, [person('ada-l', 'I take this')]);
    const held = apply(first, planTakes([first], T0));
    const spam = { ...held, comments: [...held.comments, ...Array.from({ length: 100 }, (_, i) => person('bo', 'I take this', T0 + (i + 1) * 1000))] };
    const one = planTakes([spam], T0 + DAY);
    expect(one).toHaveLength(1);
    expect(one[0]!.body.match(/loomvale-take-answered/g)).toHaveLength(50);
    const two = planTakes([apply(spam, one)], T0 + DAY);
    expect(two).toHaveLength(1);
    expect(planTakes([apply(apply(spam, one), two)], T0 + DAY)).toEqual([]);
  });
  it('a bot that quotes a marker on a later line does not mark anyone\'s comment answered', () => {
    const c = person('ada-l', 'I take this');
    const quoted = bot(`someone wrote:\n${answeredMark(5, c.id)}`);
    expect(planTakes([task(5, [c, quoted])], T0)).toHaveLength(1);
  });
  it('a note that GitHub rejects does not stop the next one', async () => {
    const gh = new FakeGitHub([{ number: 5 }, { number: 6 }], { 5: [person('ada-l', 'I take this')], 6: [person('bo', 'I take this')] });
    const write = gh.write.bind(gh);
    let calls = 0;
    const client: LoopClient = { dryRun: false, get: gh.get.bind(gh), list: gh.list.bind(gh), write: async (m, p, b) => { if (calls++ === 0) throw new Error('422'); return write(m, p, b); } };
    const lines: string[] = [];
    expect(await runTakes({ client, repository: 'o/r', now: new Date(T0), log: (l) => lines.push(l) })).toBe(1);
    expect(lines.join('\n')).toContain('was not posted: 422');
  });
});

describe('what the run counts as posted', () => {
  const refused = (dryRun: boolean): LoopClient => {
    const gh = new FakeGitHub([{ number: 5 }], { 5: [person('ada-l', 'I take this')] });
    return { dryRun, get: gh.get.bind(gh), list: gh.list.bind(gh), write: async () => undefined };
  };
  it('a note GitHub refused with a 403 is not counted, and the log says it is left for the next run', async () => {
    const lines: string[] = [];
    expect(await runTakes({ client: refused(false), repository: 'o/r', now: new Date(T0), log: (l) => lines.push(l) })).toBe(0);
    expect(lines[0]).toBe('task takes: 1 task read, 0 notes posted, 1 refused by GitHub and left for the next run');
  });
  it('a dry run counts the notes it would post', async () => {
    expect(await runTakes({ client: refused(true), repository: 'o/r', now: new Date(T0), log: () => {} })).toBe(1);
  });
});

describe('the run', () => {
  it('reads the open task issues, posts the due notes with the loop\'s own client, and the second run posts nothing', async () => {
    const gh = new FakeGitHub([{ number: 5 }, { number: 6, pull_request: {} }], { 5: [person('ada-l', 'I take this')], 6: [person('bo', 'I take this')] });
    const lines: string[] = [];
    expect(await runTakes({ client: gh, repository: 'o/r', now: new Date(T0 + DAY), log: (l) => lines.push(l) })).toBe(1);
    expect(gh.posted[0]!.path).toBe('/repos/o/r/issues/5/comments');
    expect(lines[0]).toBe('task takes: 1 task read, 1 note posted');
    expect(await runTakes({ client: gh, repository: 'o/r', now: new Date(T0 + 2 * DAY), log: () => {} })).toBe(0);
  });
  it('a pull request of the taker that says "Closes #5" renews the claim; another person\'s, or a mention, does not', async () => {
    const first = new FakeGitHub([{ number: 5 }], { 5: [person('ada-l', 'I take this')] });
    await runTakes({ client: first, repository: 'o/r', now: new Date(T0), log: () => {} });
    const comments = first.comments;
    const run = async (pulls: ConstructorParameters<typeof FakeGitHub>[2], now: number): Promise<number> => {
      const gh = new FakeGitHub([{ number: 5 }], { 5: [...comments[5]!] }, pulls);
      return runTakes({ client: gh, repository: 'o/r', now: new Date(now), log: () => {} });
    };
    const pr = (user: string, body: string): NonNullable<ConstructorParameters<typeof FakeGitHub>[2]> => [{ number: 9, user, body, sha: 'abcdef1', commit: at(T0 + 6 * DAY), updated: at(T0 + 6 * DAY) }];
    // day 8: without work it ran out (one note); with the taker's pull request it still holds (none)
    expect(await run([], T0 + 8 * DAY)).toBe(1);
    expect(await run(pr('ada-l', 'Closes #5'), T0 + 8 * DAY)).toBe(0);
    expect(await run(pr('Ada-L', 'Closes #5'), T0 + 8 * DAY)).toBe(0);
    expect(await run(pr('someone-else', 'Closes #5'), T0 + 8 * DAY)).toBe(1);
    expect(await run(pr('ada-l', 'Part of #5'), T0 + 8 * DAY)).toBe(1);
  });
  it('a made-up future commit date does not keep the claim alive, even when the taker comments on their own pull request to move updated_at', async () => {
    const first = new FakeGitHub([{ number: 5 }], { 5: [person('ada-l', 'I take this')] });
    await runTakes({ client: first, repository: 'o/r', now: new Date(T0), log: () => {} });
    // updated_at is day 8 (a comment), the commit says 2099: it is no work, so the claim of day 0 has run out on day 9
    const gh = new FakeGitHub([{ number: 5 }], { 5: [...first.comments[5]!] }, [{ number: 9, user: 'ada-l', body: 'Closes #5', sha: 'abcdef1', commit: '2099-01-01T00:00:00Z', updated: at(T0 + 8 * DAY) }]);
    expect(await runTakes({ client: gh, repository: 'o/r', now: new Date(T0 + 9 * DAY), log: () => {} })).toBe(1);
    expect(gh.posted[0]!.body).toContain('ran out');
  });
});

describe('the time a commit counts', () => {
  it('a date inside the skew is cut to updated_at, one far ahead is no work, an earlier one stands', () => {
    expect(trustedPush('2026-12-05T10:10:00Z', '2026-12-05T10:00:00Z')).toBe('2026-12-05T10:00:00Z');
    expect(trustedPush('2026-12-07T10:00:00Z', '2026-12-05T10:00:00Z')).toBeNull();
    expect(trustedPush('2026-12-04T10:00:00Z', '2026-12-05T10:00:00Z')).toBe('2026-12-04T10:00:00Z');
    expect(trustedPush(null, '2026-12-05T10:00:00Z')).toBeNull();
    expect(trustedPush('not a date', '2026-12-05T10:00:00Z')).toBeNull();
  });
});
