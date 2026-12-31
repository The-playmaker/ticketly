import { describe, expect, it, vi } from "vitest";
import { createTtlCache } from "@/lib/auth/scanner-cache";

describe("scanner TTL cache", () => {
  it("reuses a value within the TTL and reloads after it", async () => {
    const cache = createTtlCache<number>(1000);
    const load = vi.fn(async () => 42);
    expect(await cache.get("u1", load, 0)).toBe(42);
    expect(await cache.get("u1", load, 999)).toBe(42);
    expect(load).toHaveBeenCalledTimes(1);
    await cache.get("u1", load, 1000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares in-flight loads", async () => {
    const cache = createTtlCache<number>(1000);
    let resolve!: (n: number) => void;
    const load = vi.fn(() => new Promise<number>((r) => (resolve = r)));
    const a = cache.get("k", load, 0);
    const b = cache.get("k", load, 1);
    resolve(7);
    expect(await a).toBe(7);
    expect(await b).toBe(7);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not cache failures", async () => {
    const cache = createTtlCache<number>(1000);
    const load = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce(5);
    await expect(cache.get("k", load, 0)).rejects.toThrow("db down");
    expect(await cache.get("k", load, 1)).toBe(5);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps keys separate", async () => {
    const cache = createTtlCache<string>(1000);
    expect(await cache.get("a", async () => "A", 0)).toBe("A");
    expect(await cache.get("b", async () => "B", 0)).toBe("B");
  });
});
