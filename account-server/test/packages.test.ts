// Uploads that are cut off, run at the same time or meet a delete: D1 never names a package that is not there, and an
// account an older server left stuck recovers with the published apps (packages.ts).
import { createExecutionContext, env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { snapKey, sweepPackages } from "../src/packages";
import { api, b64, clientKeys, freshIp, rand, signed, signupUser, upload } from "./helpers";

type User = Awaited<ReturnType<typeof signupUser>>;
const workerFetch = worker.fetch as unknown as (r: Request, e: Env, c: ExecutionContext) => Promise<Response>;
const HOURS = 3600;
const inHours = (n: number) => Math.floor(Date.now() / 1000) + n * HOURS;

interface Row {
  version: number;
  size: number;
  dek_id: string;
}
const rowOf = (u: User) => env.DB.prepare("SELECT version, size, dek_id FROM snapshots WHERE user_id = ?").bind(u.userId).first<Row>();
const keysOf = async (u: User) => (await env.SNAPSHOTS.list({ prefix: `snap/${u.userId}` })).objects.map((o) => o.key);
const meta = async (u: User) => (await api("/v1/sync/meta", { token: u.token })).json<{ version: number; size: number; dekId: string | null }>();
const bytes = async (res: Response) => new Uint8Array(await res.arrayBuffer());

async function download(u: User) {
  const res = await api("/v1/sync/snapshot", { token: u.token });
  if (res.status === 404) return null;
  expect(res.status).toBe(200);
  return { version: Number(res.headers.get("X-Snapshot-Version")), dekId: res.headers.get("X-Dek-Id"), blob: await bytes(res) };
}

/** What D1 names lies in R2, under its version and key. */
async function expectNamedPackageExists(u: User) {
  const row = await rowOf(u);
  if (!row || row.size === 0) return;
  const found = [await env.SNAPSHOTS.head(snapKey(u.userId)), await env.SNAPSHOTS.head(`${snapKey(u.userId)}/${row.version}-${row.dek_id}`)];
  expect(found.some((o) => o?.customMetadata?.version === String(row.version) && o.customMetadata.dekId === row.dek_id && o.size === row.size)).toBe(true);
}

/** The published app's sync with something of its own to save (native/src/core/account/sync.ts run). Returns what it saw. */
async function appSync(u: User, highest: number, blob: Uint8Array, dekId = u.keys.dekId) {
  const seen: Uint8Array[] = [];
  let base = highest;
  const takeNewer = async () => {
    const remote = await download(u);
    if (!remote) throw new Error("sync stopped: no package although the server named one");
    if (remote.version < highest) throw new Error("sync stopped: rollback");
    expect(remote.dekId).toBe(dekId);
    seen.push(remote.blob);
    base = remote.version;
  };
  const current = await meta(u);
  if (current.size === 0 || current.version === 0) base = current.version;
  else if (current.version > highest) await takeNewer();
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await upload(u.token, blob, base, dekId);
    if (res.status === 200) return { version: (await res.json<{ version: number }>()).version, seen };
    expect(res.status).toBe(409);
    await takeNewer();
  }
  throw new Error("sync stopped: conflict three times");
}

/** An env whose R2 and D1 calls pass `step` from the first R2 call on (the checks before it are not counted). */
function steppedEnv(step: () => Promise<void> | void, running: Promise<unknown>[] = []): Env {
  let started = false;
  const run = <T>(call: () => T): T => {
    const result = call();
    running.push(Promise.resolve(result).catch(() => undefined));
    return result;
  };
  const real = Symbol("statement");
  type Wrapped = { [real]: D1PreparedStatement };
  const statement = (s: D1PreparedStatement): unknown => ({
    [real]: s,
    bind: (...values: unknown[]) => statement(s.bind(...values)),
    ...Object.fromEntries(
      (["run", "first", "all"] as const).map((name) => [
        name,
        async () => {
          if (started) await step();
          return run(() => s[name]());
        },
      ]),
    ),
  });
  const db = {
    prepare: (sql: string) => statement(env.DB.prepare(sql)),
    batch: async (list: Wrapped[]) => {
      if (started) await step();
      return run(() => env.DB.batch(list.map((s) => s[real])));
    },
  };
  const bucket = Object.fromEntries(
    (["put", "get", "head", "delete", "list"] as const).map((name) => [
      name,
      async (...args: unknown[]) => {
        started = true;
        await step();
        return run(() => (env.SNAPSHOTS[name] as (...a: unknown[]) => unknown)(...args));
      },
    ]),
  );
  return new Proxy(env, { get: (target, key) => (key === "SNAPSHOTS" ? bucket : key === "DB" ? db : Reflect.get(target, key)) });
}

/** The Worker does `steps` storage calls and is then gone. Returns whether it got to the end before that. */
async function cutAfter(steps: number, request: Request): Promise<boolean> {
  let used = 0;
  let cut = false;
  const running: Promise<unknown>[] = [];
  const broken = steppedEnv(() => {
    if (cut || used >= steps) {
      cut = true;
      throw new Error("cut off");
    }
    used++;
  }, running);
  await workerFetch(await signed(request), broken, createExecutionContext());
  // a call that had left the Worker still arrives
  await Promise.all(running);
  return !cut;
}

const putRequest = (u: User, blob: Uint8Array, base: number) =>
  new Request("https://api.example.com/v1/sync/snapshot", {
    method: "PUT",
    body: blob,
    headers: {
      Authorization: `Bearer ${u.token}`,
      "Content-Type": "application/octet-stream",
      "Content-Length": String(blob.byteLength),
      "If-Match": String(base),
      "X-Dek-Id": u.keys.dekId,
      "CF-Connecting-IP": freshIp(),
    },
  });

function rotateRequest(u: User, dekId: string, base: number, blob: Uint8Array) {
  const form = new FormData();
  form.append(
    "meta",
    JSON.stringify({
      oldDekId: u.keys.dekId,
      dekId,
      dekProof: b64(rand(32)),
      chainMac: b64(rand(32)),
      devices: [{ deviceId: u.deviceId, sealedDek: b64(rand(80)), mac: b64(rand(32)) }],
      wrappedDek: b64(rand(72)),
      removed: [],
    }),
  );
  form.append("snapshot", new Blob([blob]), "snapshot.bin");
  return new Request("https://api.example.com/v1/account/rotate", {
    method: "POST",
    body: form,
    headers: { Authorization: `Bearer ${u.token}`, "If-Match": String(base), "CF-Connecting-IP": freshIp() },
  });
}

/** Runs `request` and lets `between` happen after its first `steps` storage calls. */
async function interrupted(steps: number, request: Request, between: () => Promise<void>): Promise<{ res: Response; reached: boolean }> {
  let used = 0;
  let reached = false;
  let pause: Promise<void> | null = null;
  const paused = steppedEnv(() => {
    if (used++ < steps) return;
    reached = true;
    return (pause ??= between());
  });
  const res = await workerFetch(await signed(request), paused, createExecutionContext());
  return { res, reached };
}

/** Puts the account into the state an older server left behind: D1 names a package that was never written. */
async function leaveStuck(u: User, d1: { version: number; size: number; dekId?: string }, r2: { version: number; blob: Uint8Array; dekId?: string } | null, age = HOURS) {
  await env.DB.prepare(
    "INSERT INTO snapshots (user_id, version, size, dek_id, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(user_id) DO UPDATE SET version = ?2, size = ?3, dek_id = ?4, updated_at = ?5",
  )
    .bind(u.userId, d1.version, d1.size, d1.dekId ?? u.keys.dekId, Math.floor(Date.now() / 1000) - age)
    .run();
  if (r2) {
    await env.SNAPSHOTS.put(snapKey(u.userId), r2.blob, {
      httpMetadata: { contentType: "application/octet-stream" },
      customMetadata: { version: String(r2.version), dekId: r2.dekId ?? u.keys.dekId },
    });
  }
}

describe("an upload cut off after any step", () => {
  for (const base of [0, 1]) {
    it(`leaves a package behind that every device can go on from (${base === 0 ? "first upload" : "later upload"})`, async () => {
      let steps = 0;
      for (let done = false; !done; steps++) {
        const u = await signupUser();
        const before = rand(90);
        const cut = rand(100);
        if (base === 1) expect((await upload(u.token, before, 0, u.keys.dekId)).status).toBe(200);
        done = await cutAfter(steps, putRequest(u, cut, base));

        await expectNamedPackageExists(u);
        const next = rand(110);
        const synced = await appSync(u, base, next);
        // what it merged is the package from before or the cut-off one, never anything else
        for (const blob of synced.seen) expect([before, cut]).toContainEqual(blob);
        expect(await download(u)).toEqual({ version: synced.version, dekId: u.keys.dekId, blob: next });
        expect(await rowOf(u)).toEqual({ version: synced.version, size: 110, dek_id: u.keys.dekId });

        await sweepPackages(env, inHours(2));
        expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
        expect((await download(u))?.blob).toEqual(next);
      }
      // stored, moved, replaced, cleaned up: the loop really stopped the upload in between
      expect(steps).toBeGreaterThan(5);
    });
  }

  it("is finished by the daily sweep when no device comes back", async () => {
    for (let steps = 0, done = false; !done; steps++) {
      const u = await signupUser();
      const before = rand(90);
      const cut = rand(100);
      expect((await upload(u.token, before, 0, u.keys.dekId)).status).toBe(200);
      done = await cutAfter(steps, putRequest(u, cut, 1));
      // an upload that may still be running is left alone
      const during = await keysOf(u);
      await sweepPackages(env);
      expect(await keysOf(u)).toEqual(during);

      await sweepPackages(env, inHours(2));
      expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
      await expectNamedPackageExists(u);
      expect((await download(u))?.blob).toEqual(steps === 0 ? before : cut);
    }
  });

  it("a key change either did not happen or is complete", async () => {
    let steps = 0;
    for (let done = false; !done; steps++) {
      const u = await signupUser();
      const before = rand(90);
      const rotated = rand(100);
      expect((await upload(u.token, before, 0, u.keys.dekId)).status).toBe(200);
      const newDek = `dek-${b64(rand(6))}`;
      done = await cutAfter(steps, rotateRequest(u, newDek, 1, rotated));

      await expectNamedPackageExists(u);
      const account = await env.DB.prepare("SELECT dek_id FROM users WHERE id = ?").bind(u.userId).first<{ dek_id: string }>();
      const changed = account?.dek_id === newDek;
      expect(await meta(u)).toMatchObject({ version: changed ? 2 : 1, dekId: account?.dek_id });
      expect(await download(u)).toEqual({ version: changed ? 2 : 1, dekId: account?.dek_id, blob: changed ? rotated : before });

      await sweepPackages(env, inHours(2));
      expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
      const next = rand(110);
      expect((await appSync(u, changed ? 2 : 1, next, account?.dek_id)).seen).toEqual([]);
      expect((await download(u))?.blob).toEqual(next);
    }
    expect(steps).toBeGreaterThan(4);
  });
});

describe("uploads at the same time", () => {
  it("exactly one wins, whenever the other one comes in between", async () => {
    let steps = 0;
    for (let reached = true; reached; steps++) {
      const u = await signupUser();
      expect((await upload(u.token, rand(90), 0, u.keys.dekId)).status).toBe(200);
      // same size on purpose: only the content tells them apart
      const [a, b] = [rand(100), rand(100)];
      let second = 0;
      const first = await interrupted(steps, putRequest(u, a, 1), async () => {
        const res = await upload(u.token, b, 1, u.keys.dekId);
        second = res.status;
        if (second === 409) expect(await res.json()).toMatchObject({ error: "version_conflict" });
      });
      reached = first.reached;
      if (reached) expect([first.res.status, second].sort()).toEqual([200, 409]);
      else expect(first.res.status).toBe(200);
      const winner = first.res.status === 200 ? a : b;
      expect(await download(u)).toEqual({ version: 2, dekId: u.keys.dekId, blob: winner });
      expect(await rowOf(u)).toEqual({ version: 2, size: 100, dek_id: u.keys.dekId });
      expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
      // the other device merges and goes on
      expect((await appSync(u, 1, rand(80))).version).toBe(3);
    }
    expect(steps).toBeGreaterThan(5);
  });

  it("exactly one of several real parallel requests wins", async () => {
    for (const base of [0, 1]) {
      const u = await signupUser();
      if (base === 1) expect((await upload(u.token, rand(90), 0, u.keys.dekId)).status).toBe(200);
      const blobs = Array.from({ length: 5 }, () => rand(100));
      const results = await Promise.all(blobs.map((blob) => upload(u.token, blob, base, u.keys.dekId)));
      expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
      expect(await download(u)).toEqual({ version: base + 1, dekId: u.keys.dekId, blob: blobs[results.findIndex((r) => r.status === 200)] });
      expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
    }
  });

  it("a key change in between wins, and the upload under the old key leaves nothing", async () => {
    for (let steps = 0, reached = true; reached; steps++) {
      const u = await signupUser();
      expect((await upload(u.token, rand(90), 0, u.keys.dekId)).status).toBe(200);
      const newDek = `dek-${b64(rand(6))}`;
      const rotated = rand(120);
      let status = 0;
      const first = await interrupted(steps, putRequest(u, rand(100), 1), async () => {
        status = (await workerFetch(await signed(rotateRequest(u, newDek, 1, rotated)), env, createExecutionContext())).status;
      });
      reached = first.reached;
      if (!reached) break;
      expect([first.res.status, status].sort()).toEqual([200, 409]);
      if (status === 200) expect(await download(u)).toEqual({ version: 2, dekId: newDek, blob: rotated });
      await expectNamedPackageExists(u);
      expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
    }
  });
});

describe("an account an older server left stuck", () => {
  it("D1 at version 82, the package still 81: the next sync merges it and uploads 82", async () => {
    const u = await signupUser();
    const old = rand(42509);
    await leaveStuck(u, { version: 82, size: 42553 }, { version: 81, blob: old });
    expect(await meta(u)).toMatchObject({ version: 82, size: 42553 });

    const merged = rand(42600);
    const phone = await appSync(u, 81, merged);
    expect(phone).toEqual({ version: 82, seen: [old] });
    expect(await rowOf(u)).toEqual({ version: 82, size: 42600, dek_id: u.keys.dekId });
    // a device that was behind gets the merged package
    expect((await appSync(u, 80, rand(500))).seen).toEqual([merged]);
    expect(await meta(u)).toMatchObject({ version: 83 });
    expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
  });

  it("two devices that recover at the same time both end up in step", async () => {
    const u = await signupUser();
    const old = rand(300);
    await leaveStuck(u, { version: 82, size: 310 }, { version: 81, blob: old });
    const both = await Promise.all([appSync(u, 81, rand(400)), appSync(u, 70, rand(410))]);
    expect(both.map((s) => s.version).sort()).toEqual([82, 83]);
    expect(both.map((s) => s.seen[0])).toEqual([old, old]);
    await expectNamedPackageExists(u);
  });

  it("the package ahead of D1 counts as it is", async () => {
    const u = await signupUser();
    const blob = rand(200);
    await leaveStuck(u, { version: 81, size: 190 }, { version: 82, blob });
    expect(await download(u)).toEqual({ version: 82, dekId: u.keys.dekId, blob });
    expect(await rowOf(u)).toEqual({ version: 82, size: 200, dek_id: u.keys.dekId });
    expect((await appSync(u, 82, rand(210))).version).toBe(83);
  });

  it("without a usable package the devices upload their own data, on the same version", async () => {
    for (const r2 of [null, { version: 3, blob: rand(50), dekId: "dek-from-before" }]) {
      const u = await signupUser();
      await leaveStuck(u, { version: 4, size: 60 }, r2);
      expect(await download(u)).toBeNull();
      expect(await meta(u)).toMatchObject({ version: 4, size: 0, dekId: null });
      expect(await appSync(u, 3, rand(70))).toEqual({ version: 5, seen: [] });
      expect(await keysOf(u)).toEqual([snapKey(u.userId)]);
    }
  });

  it("is left alone while an upload of the older server may still be writing", async () => {
    const u = await signupUser();
    const old = rand(50);
    await leaveStuck(u, { version: 2, size: 60 }, { version: 1, blob: old }, 5);
    expect(await download(u)).toEqual({ version: 1, dekId: u.keys.dekId, blob: old });
    expect(await rowOf(u)).toMatchObject({ version: 2, size: 60 });
  });

  it("the sweep never removes the only package it has", async () => {
    const u = await signupUser();
    const old = rand(50);
    await leaveStuck(u, { version: 2, size: 60 }, { version: 1, blob: old });
    await sweepPackages(env, inHours(2));
    expect((await download(u))?.blob).toEqual(old);
  });
});

describe("a package stored by the older server", () => {
  it("is read, replaced and deleted as before", async () => {
    const u = await signupUser();
    const old = rand(64);
    await leaveStuck(u, { version: 7, size: 64 }, { version: 7, blob: old }, 0);
    expect(await download(u)).toEqual({ version: 7, dekId: u.keys.dekId, blob: old });
    const next = rand(70);
    expect((await upload(u.token, next, 7, u.keys.dekId)).status).toBe(200);
    // the older server reads this key: it could take over again
    const stored = await env.SNAPSHOTS.get(snapKey(u.userId));
    expect(stored?.customMetadata).toEqual({ version: "8", dekId: u.keys.dekId });
    expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(next);
    expect((await api("/v1/sync", { method: "DELETE", token: u.token })).status).toBe(204);
    expect(await keysOf(u)).toEqual([]);
  });
});

describe("deleting", () => {
  const deletes: Record<string, (u: User) => Promise<Response>> = {
    "the synced data": (u) => api("/v1/sync", { method: "DELETE", token: u.token }),
    "the account": (u) => api("/v1/account", { method: "DELETE", token: u.token }),
    "everything with start fresh": (u) => {
      const k = clientKeys();
      return api("/v1/account/start-fresh", {
        token: u.token,
        body: { dekId: k.dekId, dekProof: k.dekProof, wrappedDek: k.wrappedDek, device: { name: "Phone", devicePub: k.devicePub, sealedDek: k.sealedDek, mac: k.mac } },
      });
    },
  };
  for (const [what, remove] of Object.entries(deletes)) {
    it(`${what} removes every package, also of a cut-off upload`, async () => {
      for (const base of [0, 1]) {
        for (let steps = 0, done = false; !done; steps++) {
          const u = await signupUser();
          if (base === 1) expect((await upload(u.token, rand(90), 0, u.keys.dekId)).status).toBe(200);
          done = await cutAfter(steps, putRequest(u, rand(100), base));
          expect((await remove(u)).status).toBeLessThan(300);
          expect(await keysOf(u), `cut after ${steps}`).toEqual([]);
          const row = await rowOf(u);
          expect(row?.size ?? 0).toBe(0);
        }
      }
    });

    it(`${what} while an upload is running leaves nothing of it`, async () => {
      for (let steps = 0, reached = true; reached; steps++) {
        const u = await signupUser();
        expect((await upload(u.token, rand(90), 0, u.keys.dekId)).status).toBe(200);
        ({ reached } = await interrupted(steps, putRequest(u, rand(100), 1), async () => {
          expect((await remove(u)).status).toBeLessThan(300);
        }));
        if (!reached) break;
        expect((await rowOf(u))?.size ?? 0).toBe(0);
        expect(await keysOf(u), `after ${steps}`).toEqual([]);
      }
    });
  }

  it("the versions go on after a delete, and the next upload works", async () => {
    const u = await signupUser();
    expect((await upload(u.token, rand(90), 0, u.keys.dekId)).status).toBe(200);
    await cutAfter(1, putRequest(u, rand(100), 1));
    await api("/v1/sync", { method: "DELETE", token: u.token });
    await api("/v1/sync", { method: "DELETE", token: u.token });
    expect(await meta(u)).toMatchObject({ version: 2, size: 0, dekId: null });
    expect(await appSync(u, 1, rand(50))).toEqual({ version: 3, seen: [] });
  });

  it("the sweep removes packages whose account or data is gone", async () => {
    const u = await signupUser();
    const gone = `snap/${crypto.randomUUID()}`;
    for (const key of [gone, `${gone}/3-dek-x`, `${snapKey(u.userId)}/1-dek-other`]) {
      await env.SNAPSHOTS.put(key, rand(10), { customMetadata: { version: "3", dekId: "dek-x" } });
    }
    await sweepPackages(env, inHours(2));
    expect((await env.SNAPSHOTS.list({ prefix: gone })).objects).toEqual([]);
    expect(await keysOf(u)).toEqual([]);
  });
});
