/**
 * The encrypted packages in R2 and the row in D1 that names the valid one.
 *
 *   snap/<userId>                    the current package
 *   snap/<userId>/<version>-<dekId>  the same package while an upload is under way
 *
 * An upload may be cut off after any step, so the steps go in this order:
 *   1. The package is stored under its own version and key. Only one upload per version gets that place.
 *   2. D1 moves from version - 1 to version, only if nothing else moved it. From here on the upload counts.
 *   3. The package replaces the current one, then its copy from step 1 goes. While the current one is not the one D1
 *      names, readers get the copy, so D1 never names a package that is not there.
 * Cut off after 1: the next upload of that version (or the daily sweep) takes the stored package over. After 2: readers
 * get the copy; the next upload or the sweep finishes step 3.
 *
 * Until 4.6.3 the server moved D1 first and wrote the package afterwards. A cut-off upload left D1 one version ahead of
 * the package for good. currentPackage puts such a row back to the package that is there.
 */
import { now } from "./session";

export interface PackageRow {
  version: number;
  size: number;
  dek_id: string;
  updated_at: number;
}

type Named = Pick<PackageRow, "version" | "size" | "dek_id">;

/** An upload of the server before this one may still be writing its package this long after it moved D1. */
export const SETTLE_SECONDS = 120;
/** The sweep leaves younger objects alone: their upload may still be running. */
export const SWEEP_AFTER_SECONDS = 3600;
const SWEEP_MAX_REPAIRS = 200;
const DELETE_MAX = 1000;

export const snapKey = (userId: string) => `snap/${userId}`;
const stagedKey = (userId: string, p: Pick<Named, "version" | "dek_id">) => `snap/${userId}/${p.version}-${p.dek_id}`;

function parseKey(key: string): { key: string; userId: string; version: number | null; dekId: string } | null {
  const m = /^snap\/([^/]+)(?:\/(\d{1,15})-([A-Za-z0-9_-]+))?$/.exec(key);
  return m ? { key, userId: m[1]!, version: m[2] === undefined ? null : Number(m[2]), dekId: m[3] ?? "" } : null;
}

const holds = (obj: R2Object | null | undefined, p: Named) =>
  obj != null && obj.customMetadata?.version === String(p.version) && obj.customMetadata.dekId === p.dek_id && obj.size === p.size;

const same = (row: Named | null, p: Named) =>
  row !== null && row.version === p.version && row.size === p.size && row.dek_id === p.dek_id;

/** `replaces`: the object the write may replace; null when there must be none. Returns null when that is not so. */
function put(env: Env, key: string, blob: Uint8Array | ArrayBuffer, p: Named, replaces: R2Object | null): Promise<R2Object | null> {
  return env.SNAPSHOTS.put(key, blob, {
    httpMetadata: { contentType: "application/octet-stream" },
    customMetadata: { version: String(p.version), dekId: p.dek_id },
    onlyIf: replaces ? { etagMatches: replaces.etag } : new Headers({ "If-None-Match": "*" }),
  });
}

/** Size 0: no data (after DELETE sync). A package under a key the account no longer has counts as none as well. */
const USABLE_SIZE = "CASE WHEN s.dek_id = u.dek_id THEN s.size ELSE 0 END";

export function snapshotRow(env: Env, userId: string): Promise<PackageRow | null> {
  return env.DB.prepare(
    `SELECT s.version, ${USABLE_SIZE} AS size, s.dek_id, s.updated_at FROM snapshots s JOIN users u ON u.id = s.user_id WHERE s.user_id = ?`,
  )
    .bind(userId)
    .first<PackageRow>();
}

/** Step 1. `staged` is null when another upload of this version and key has that place already. */
export async function stage(env: Env, userId: string, p: Named, blob: Uint8Array): Promise<{ staged: R2Object | null; current: R2Object | null }> {
  const [staged, current] = await Promise.all([
    put(env, stagedKey(userId, p), blob, p, null),
    env.SNAPSHOTS.head(snapKey(userId)),
  ]);
  return { staged, current };
}

export function unstage(env: Env, userId: string, p: Named): Promise<void> {
  return env.SNAPSHOTS.delete(stagedKey(userId, p));
}

/** Step 2 of an upload. A key change moves the row in its own transaction (rotate.ts). */
async function claim(env: Env, userId: string, previous: PackageRow | null, p: Named, t: number): Promise<boolean> {
  const keyIsCurrent = "(SELECT dek_id FROM users WHERE id = ?) = ?";
  const { meta } = await (previous
    ? env.DB.prepare(
        `UPDATE snapshots SET version = ?, size = ?, dek_id = ?, updated_at = ? WHERE user_id = ? AND version = ? AND ${keyIsCurrent}`,
      ).bind(p.version, p.size, p.dek_id, t, userId, previous.version, userId, p.dek_id)
    : env.DB.prepare(
        `INSERT INTO snapshots (user_id, version, size, dek_id, updated_at) SELECT ?, ?, ?, ?, ? WHERE ${keyIsCurrent}
         ON CONFLICT(user_id) DO NOTHING`,
      ).bind(userId, p.version, p.size, p.dek_id, t, userId, p.dek_id)
  ).run();
  return (meta.changes ?? 0) > 0;
}

/**
 * Step 3. `blob` null: it is read from the copy. `seen`: the current object as it was before step 2, saves the first look.
 * Never throws: the upload already counts, and until this is done readers get the copy.
 */
export async function publish(
  env: Env,
  userId: string,
  p: Named,
  blob: Uint8Array | null,
  previous: Named | null,
  seen?: R2Object | null,
): Promise<void> {
  try {
    let current = seen;
    let done = holds(current, p);
    for (let tries = 0; !done; tries++) {
      if (current === undefined) {
        current = await env.SNAPSHOTS.head(snapKey(userId));
        done = holds(current, p);
        if (done || !same(await snapshotRow(env, userId), p)) break;
      }
      const data = blob ?? (await (await env.SNAPSHOTS.get(stagedKey(userId, p)))?.arrayBuffer());
      if (!data) return;
      const written = await put(env, snapKey(userId), data, p, current ?? null);
      if (written) done = true;
      else if (tries >= 3) return;
      else current = undefined;
    }
    const row = await snapshotRow(env, userId);
    const obsolete = [stagedKey(userId, p)];
    if (same(row, p)) {
      if (!done) return;
      if (previous) obsolete.push(stagedKey(userId, previous));
    } else if ((!row || row.size === 0) && done) {
      // the data or the account was deleted while this upload was finishing
      obsolete.push(snapKey(userId));
    }
    await env.SNAPSHOTS.delete(obsolete);
  } catch (err) {
    console.error(JSON.stringify({ msg: "publish_failed", error: (err as Error)?.name ?? "unknown" }));
  }
}

/** The package of an upload that was cut off after step 1, or is still running: D1 takes it over. */
async function adopt(env: Env, userId: string, previous: PackageRow | null, version: number, dekId: string, t: number): Promise<void> {
  const staged = await env.SNAPSHOTS.head(stagedKey(userId, { version, dek_id: dekId }));
  if (!staged) return;
  const p = { version, size: staged.size, dek_id: dekId };
  if (await claim(env, userId, previous, p, t)) await publish(env, userId, p, null, previous);
}

/** Stores an upload built on `previous`. False: another upload of this version won. */
export async function store(env: Env, userId: string, previous: PackageRow | null, p: Named, blob: Uint8Array, t: number): Promise<boolean> {
  const { staged, current } = await stage(env, userId, p, blob);
  if (!staged) {
    await adopt(env, userId, previous, p.version, p.dek_id, t);
    return false;
  }
  if (await claim(env, userId, previous, p, t)) {
    await publish(env, userId, p, blob, previous, current);
    return true;
  }
  // Either another upload won, or one that came later took this package over (adopt). In the first case the winner's
  // package is the current one by now, because its place next to it was free again.
  const main = await env.SNAPSHOTS.head(snapKey(userId));
  if (same(await snapshotRow(env, userId), p) && (!holds(main, p) || main?.etag === staged.etag)) {
    await publish(env, userId, p, blob, previous);
    return true;
  }
  await unstage(env, userId, p);
  return false;
}

/** The package D1 names. Null: no data. */
export async function currentPackage(env: Env, userId: string): Promise<R2ObjectBody | null> {
  for (let tries = 0; ; tries++) {
    const [row, main] = await Promise.all([snapshotRow(env, userId), env.SNAPSHOTS.get(snapKey(userId))]);
    if (row && row.size > 0 && holds(main, row)) return main;
    if (!row || row.size === 0) {
      await main?.body.cancel();
      return null;
    }
    const staged = await env.SNAPSHOTS.get(stagedKey(userId, row));
    if (staged || (tries > 0 && (tries > 4 || now() - row.updated_at < SETTLE_SECONDS))) {
      if (staged) await main?.body.cancel();
      return staged ?? main;
    }
    // Look twice: an upload may have finished between the reads.
    if (tries > 0) {
      const usable = main !== null && main.customMetadata?.dekId === row.dek_id && /^[1-9]\d{0,14}$/.test(main.customMetadata.version ?? "");
      if (await settle(env, userId, row, usable ? main : null)) {
        if (usable) return main;
        await main?.body.cancel();
        return null;
      }
    }
    await main?.body.cancel();
  }
}

/**
 * D1 names a package that was never written (see the top). The row goes back to the package that is there, with the
 * version it was sealed for, so the devices merge it and upload again. Without a usable one the version stays and the
 * size becomes 0, like after DELETE sync: every device then uploads its own data.
 */
async function settle(env: Env, userId: string, row: PackageRow, main: R2Object | null): Promise<boolean> {
  const { meta } = await env.DB.prepare(
    "UPDATE snapshots SET version = ?, size = ?, updated_at = ? WHERE user_id = ? AND version = ? AND size = ? AND dek_id = ? AND updated_at = ?",
  )
    .bind(
      main ? Number(main.customMetadata?.version) : row.version,
      main ? main.size : 0,
      main ? Math.floor(main.uploaded.getTime() / 1000) : now(),
      userId,
      row.version,
      row.size,
      row.dek_id,
      row.updated_at,
    )
    .run();
  const settled = (meta.changes ?? 0) > 0;
  if (settled) console.log(JSON.stringify({ msg: "snapshot_settled", package: main !== null }));
  return settled;
}

interface Account {
  id: string;
  account_dek: string | null;
  /** null: no snapshots row */
  version: number | null;
  size: number;
  dek_id: string;
  updated_at: number;
}

async function accountsOf(env: Env, userIds: string[]): Promise<Map<string, Account>> {
  if (userIds.length === 0) return new Map();
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.dek_id AS account_dek, s.version, ${USABLE_SIZE} AS size, s.dek_id, s.updated_at
     FROM users u LEFT JOIN snapshots s ON s.user_id = u.id WHERE u.id IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify(userIds))
    .all<Account>();
  return new Map(results.map((a) => [a.id, a]));
}

const rowOf = (a: Account): PackageRow | null =>
  a.version === null ? null : { version: a.version, size: a.size, dek_id: a.dek_id, updated_at: a.updated_at };

async function stagedOf(env: Env, userId: string) {
  const found: { key: string; version: number; dekId: string }[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.SNAPSHOTS.list({ prefix: `snap/${userId}/`, cursor });
    for (const { key } of page.objects) {
      const parsed = parseKey(key);
      if (parsed && parsed.version !== null) found.push({ key, version: parsed.version, dekId: parsed.dekId });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return found;
}

async function deleteKeys(env: Env, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += DELETE_MAX) await env.SNAPSHOTS.delete(keys.slice(i, i + DELETE_MAX));
}

/** Removes every package of an account that D1 no longer names: all of them once the account or its data is gone. */
export async function tidy(env: Env, userId: string): Promise<void> {
  const staged = await stagedOf(env, userId);
  const main = await env.SNAPSHOTS.head(snapKey(userId));
  const account = (await accountsOf(env, [userId])).get(userId);
  const row = account ? rowOf(account) : null;
  const obsolete = staged.filter((s) => {
    if (!account) return true;
    // Without a row (start fresh) an upload under the old key can no longer count.
    if (!row) return s.dekId !== account.account_dek;
    if (s.version !== row.version) return s.version < row.version;
    return row.size === 0 || s.dekId !== row.dek_id || holds(main, row);
  });
  await deleteKeys(env, [...obsolete.map((s) => s.key), ...(main && (!row || row.size === 0) ? [snapKey(userId)] : [])]);
}

/**
 * DELETE sync. The version counts on instead of starting at 0 again: the devices refuse a version below the highest they
 * saw (rollback), so a reset would stop every other device's sync for good. Size 0 marks "no data"; the next upload builds
 * on this version. It also passes the version of an upload that is under way or was cut off, so that one never counts.
 */
export async function deletePackages(env: Env, userId: string): Promise<void> {
  const ahead = (await stagedOf(env, userId)).reduce((max, s) => Math.max(max, s.version), 0);
  const t = now();
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE snapshots SET version = MAX(version + 1, ?), size = 0, updated_at = ? WHERE user_id = ? AND (size > 0 OR version < ?)",
    ).bind(ahead, t, userId, ahead),
    env.DB.prepare(
      `INSERT INTO snapshots (user_id, version, size, dek_id, updated_at)
       SELECT id, ?, 0, dek_id, ? FROM users WHERE id = ? AND dek_id IS NOT NULL AND ? > 0 ON CONFLICT(user_id) DO NOTHING`,
    ).bind(ahead, t, userId, ahead),
  ]);
  await tidy(env, userId);
}

/** Daily: finishes or removes what cut-off uploads and deletes left behind. Returns the number of packages dealt with. */
export async function sweepPackages(env: Env, t = now()): Promise<number> {
  let handled = 0;
  let repairs = 0;
  let cursor: string | undefined;
  do {
    const page = await env.SNAPSHOTS.list({ prefix: "snap/", cursor });
    const old = page.objects
      .filter((o) => o.uploaded.getTime() < (t - SWEEP_AFTER_SECONDS) * 1000)
      .map((o) => parseKey(o.key))
      .filter((o) => o !== null);
    const accounts = await accountsOf(env, [...new Set(old.map((o) => o.userId))]);
    const obsolete: string[] = [];
    for (const { key, userId, version, dekId } of old) {
      const account = accounts.get(userId);
      const row = account ? rowOf(account) : null;
      let repair: (() => Promise<void>) | null = null;
      if (version === null) {
        if (row && row.size > 0) continue;
        repair = () => tidy(env, userId);
      } else if (row && row.size > 0 && version === row.version && dekId === row.dek_id) {
        repair = () => publish(env, userId, row, null, null);
      } else if (account && version === (row?.version ?? 0) + 1 && dekId === account.account_dek) {
        repair = () => adopt(env, userId, row, version, dekId, t);
      }
      if (!repair) obsolete.push(key);
      else if (repairs++ < SWEEP_MAX_REPAIRS) await repair();
      else continue;
      handled++;
    }
    await deleteKeys(env, obsolete);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return handled;
}
