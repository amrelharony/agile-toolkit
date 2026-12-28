"use client";

import { syncEngine } from "./engine";
import { makeBlobAdapter, type BlobSyncAdapter } from "./blob-adapter";
import { makeEntityAdapter, type EntitySyncAdapter } from "./entity-adapter";

/**
 * Public registration API. Stores call these once at module load
 * (not on component mount — the registry must be populated by the
 * time the sync provider starts the engine).
 */

const blobAdapters = new Map<string, BlobSyncAdapter>();
const entityAdapters = new Map<string, EntitySyncAdapter<{ id: string }>>();

/**
 * Where a registered store's value is in a backup file, for a restore that
 * replaces the account (restore-account.ts): the stored key it comes from,
 * and how to read it out of that key's value (`stored` is the value parsed
 * as JSON, undefined when the file doesn't have the key). `read` may throw:
 * a value it can't read stops the restore before anything is sent.
 */
export interface BackupSource<T> {
  key: string;
  read: (stored: unknown) => T;
}

/** An entity kind's BackupSource, and the collection as this page holds it now. */
export interface EntityBackupSource extends BackupSource<readonly { id: string }[]> {
  current: () => readonly { id: string }[];
}

const blobBackupSources = new Map<string, BackupSource<unknown>>();
const entityBackupSources = new Map<string, EntityBackupSource>();

interface RegisterBlobOptions {
  storeKey: string;
  /** Read the current state as a JSON-serialisable value. */
  getSnapshot: () => unknown;
  /** Apply a remote snapshot to the store. */
  setSnapshot: (next: unknown) => void;
  /** Subscribe to local changes; the returned unsubscribe is wired by
   *  the sync provider. The subscribe callback should fire whenever
   *  the snapshot might have changed — the adapter handles diffing.
   *  `before` reads the snapshot as it was just before the change. */
  subscribe: (onChange: (before?: () => unknown) => void) => () => void;
  /** The store follows this browser's other tabs (blob-adapter.ts). */
  thisBrowser?: { inStep: () => boolean; readStored: () => boolean; stored: () => boolean };
  /** Optional debounce. */
  pushIntervalMs?: number;
  /** Where the value is in a backup file when that isn't `storeKey`'s own
   *  stored value (restore-account.ts reads that one itself). */
  fromBackup?: BackupSource<unknown>;
}

export function registerBlobStore(opts: RegisterBlobOptions): void {
  const existing = blobAdapters.get(opts.storeKey);
  if (existing) {
    // The adapter lives for the process lifetime, but `useCloudPersisted`'s
    // hook-side registry (registered + adapterDirty) is wiped on sign-out /
    // user-switch (resetCloudPersistedRegistry). When a hook re-mounts after
    // that wipe it calls registerBlobStore again to re-establish the
    // local-change wiring. Re-running `subscribe` re-populates the hook's
    // `adapterDirty` map (idempotent — its Map.set just overwrites). Without
    // this, edits after a re-sign-in silently stopped scheduling pushes.
    // (The engine registration itself must NOT be repeated.)
    opts.subscribe((before) => existing.markDirty(before));
    return;
  }
  const adapter = makeBlobAdapter({
    storeKey: opts.storeKey,
    getSnapshot: opts.getSnapshot,
    setSnapshot: opts.setSnapshot,
    thisBrowser: opts.thisBrowser,
    pushIntervalMs: opts.pushIntervalMs,
  });
  blobAdapters.set(opts.storeKey, adapter);
  if (opts.fromBackup) blobBackupSources.set(opts.storeKey, opts.fromBackup);
  syncEngine.register(adapter);
  // Wire the local change subscription so mutations schedule a push.
  // The unsubscribe is intentionally not tracked — registrations live
  // for the lifetime of the process.
  opts.subscribe((before) => adapter.markDirty(before));
}

interface RegisterEntityOptions<T extends { id: string }> {
  kind: string;
  getEntities: () => readonly T[];
  setEntities: (next: T[]) => void;
  subscribe: (onChange: () => void) => () => void;
  pushIntervalMs?: number;
  /** Where the collection is in a backup file. Without it, a restore leaves
   *  the account's rows of this kind alone. */
  fromBackup?: BackupSource<readonly T[]>;
}

export function registerEntityCollection<T extends { id: string }>(
  opts: RegisterEntityOptions<T>
): void {
  if (entityAdapters.has(opts.kind)) return;
  const adapter = makeEntityAdapter<T>({
    kind: opts.kind,
    getEntities: opts.getEntities,
    setEntities: opts.setEntities,
    pushIntervalMs: opts.pushIntervalMs,
  });
  entityAdapters.set(opts.kind, adapter as unknown as EntitySyncAdapter<{ id: string }>);
  if (opts.fromBackup) {
    entityBackupSources.set(opts.kind, { ...opts.fromBackup, current: opts.getEntities });
  }
  syncEngine.register(adapter);
  opts.subscribe(() => adapter.markDirty());
}

/**
 * What a restore replacing the account needs from the registry: every
 * registered blob key (with its backup source when it isn't the key's own
 * stored value) and every entity kind that knows where it is in a backup.
 */
export function registeredBackupSources(): {
  blobs: ReadonlyMap<string, BackupSource<unknown> | null>;
  entities: ReadonlyMap<string, EntityBackupSource>;
} {
  const blobs = new Map<string, BackupSource<unknown> | null>();
  blobAdapters.forEach((_, key) => blobs.set(key, blobBackupSources.get(key) ?? null));
  return { blobs, entities: new Map(entityBackupSources) };
}

/** For tests / debugging only — never use in product code. */
export function _debugListAdapters(): { blobs: string[]; entities: string[] } {
  return {
    blobs: Array.from(blobAdapters.keys()),
    entities: Array.from(entityAdapters.keys()),
  };
}
