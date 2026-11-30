// An in-memory `DevStore` for the developers' area tests (sign-in, likes, comments): the same answers the Upstash adapter gives.
import type { DevStore } from '../src/dev/store';

export class FakeStore implements DevStore {
  data = new Map<string, string>();
  ttl = new Map<string, number>();
  sets = new Map<string, Set<string>>();
  hashes = new Map<string, Map<string, string>>();
  /** how many commands were sent, for the cost lines in the PR body */
  commands = 0;
  /** the store's clock in seconds, moved only by `advance`; a key with a deadline is gone once the clock reaches it, as in Redis */
  now = 0;
  deadline = new Map<string, number>();
  /** let `seconds` pass: every key whose time is up goes */
  advance(seconds: number): void {
    this.now += seconds;
    for (const [key, at] of [...this.deadline]) {
      if (at > this.now) continue;
      this.deadline.delete(key);
      this.data.delete(key);
      this.ttl.delete(key);
      this.sets.delete(key);
      this.hashes.delete(key);
    }
  }
  private exists(key: string): boolean {
    return this.data.has(key) || this.sets.has(key) || this.hashes.has(key);
  }
  async expire(key: string, ttl: number) {
    this.commands++;
    if (this.exists(key)) this.deadline.set(key, this.now + ttl);
  }
  private hash(key: string): Map<string, string> {
    let h = this.hashes.get(key);
    if (!h) this.hashes.set(key, (h = new Map()));
    return h;
  }
  private members(key: string): Set<string> {
    let s = this.sets.get(key);
    if (!s) this.sets.set(key, (s = new Set()));
    return s;
  }
  async get(key: string) {
    this.commands++;
    return this.data.get(key) ?? null;
  }
  async set(key: string, value: string, ttl?: number) {
    this.commands++;
    this.data.set(key, value);
    if (ttl) {
      this.ttl.set(key, ttl);
      this.deadline.set(key, this.now + ttl);
    } else {
      this.ttl.delete(key);
      this.deadline.delete(key);
    }
  }
  async setnx(key: string, value: string, ttl?: number) {
    this.commands++;
    if (this.data.has(key)) return false;
    this.data.set(key, value);
    if (ttl) {
      this.ttl.set(key, ttl);
      this.deadline.set(key, this.now + ttl);
    }
    return true;
  }
  async del(...keys: string[]) {
    this.commands++;
    for (const key of keys) {
      this.data.delete(key);
      this.ttl.delete(key);
      this.deadline.delete(key);
      this.sets.delete(key);
      this.hashes.delete(key);
    }
  }
  async incr(key: string, ttl: number) {
    this.commands++;
    const n = Number(this.data.get(key) ?? 0) + 1;
    this.data.set(key, String(n));
    this.ttl.set(key, ttl);
    return n;
  }
  async mget(keys: string[]) {
    this.commands++;
    return keys.map((key) => this.data.get(key) ?? null);
  }
  async take(key: string) {
    this.commands++;
    const v = this.data.get(key) ?? null;
    this.data.delete(key);
    return v;
  }
  async sadd(key: string, member: string) {
    this.commands++;
    const s = this.members(key);
    const had = s.has(member);
    s.add(member);
    return !had;
  }
  async srem(key: string, member: string) {
    this.commands++;
    return this.members(key).delete(member);
  }
  async smembers(key: string) {
    this.commands++;
    return [...this.members(key)];
  }
  async hincrby(key: string, field: string, by: number) {
    this.commands++;
    const h = this.hash(key);
    const n = Number(h.get(field) ?? 0) + by;
    h.set(field, String(n));
    return n;
  }
  async hget(key: string, field: string) {
    this.commands++;
    return this.hash(key).get(field) ?? null;
  }
  async hset(key: string, field: string, value: string) {
    this.commands++;
    this.hash(key).set(field, value);
  }
  async hdel(key: string, ...fields: string[]) {
    this.commands++;
    for (const f of fields) this.hash(key).delete(f);
  }
  async hgetall(key: string) {
    this.commands++;
    return Object.fromEntries(this.hash(key));
  }
  async hlen(key: string) {
    this.commands++;
    return this.hash(key).size;
  }
}
