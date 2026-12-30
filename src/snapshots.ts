import { App } from "obsidian";
import { computeConfigDiff } from "./core";
import { isProActive } from "./license";
import type {
	ConfigSnapshot,
	ConfigSnapshotMeta,
	SnapshotDiffItem,
	SyncCockpitSettings,
} from "./types";

/**
 * Stored as .md files inside a non-dot folder so Obsidian Sync replicates snapshots
 * cleanly across devices without requiring dot-folder or unsupported-file sync.
 */
export const SNAPSHOT_DIR = "_sync-cockpit/snapshots";

/**
 * Safe list of Obsidian config files to protect against reverse-sync overwrites.
 * Intentionally excludes plugin data.json files so secrets/tokens are never duplicated.
 */
const PROTECTED_CONFIG_FILES = [
	"app.json",
	"appearance.json",
	"hotkeys.json",
	"core-plugins.json",
	"core-plugins-migration.json",
	"community-plugins.json",
	"graph.json",
	"bookmarks.json",
];

async function ensureDir(app: App, dirPath: string): Promise<void> {
	const adapter = app.vault.adapter;
	const parts = dirPath.split("/").filter(Boolean);
	let current = "";
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		if (!(await adapter.exists(current))) {
			await adapter.mkdir(current);
		}
	}
}

function serializeSnapshotMarkdown(snapshot: ConfigSnapshot): string {
	return [
		"---",
		`id: ${JSON.stringify(snapshot.id)}`,
		`createdAt: ${JSON.stringify(snapshot.createdAt)}`,
		`deviceName: ${JSON.stringify(snapshot.deviceName)}`,
		`reason: ${JSON.stringify(snapshot.reason)}`,
		"---",
		"",
		"```json",
		JSON.stringify(snapshot, null, 2),
		"```",
		"",
	].join("\n");
}

function parseSnapshotFile(raw: string): ConfigSnapshot | null {
	const trimmed = raw.trim();
	if (trimmed.startsWith("{")) {
		try {
			return JSON.parse(trimmed) as ConfigSnapshot;
		} catch {
			return null;
		}
	}
	const match = raw.match(/```json\s*([\s\S]*?)```/);
	if (match) {
		try {
			return JSON.parse(match[1]) as ConfigSnapshot;
		} catch {
			return null;
		}
	}
	return null;
}

export async function readLiveConfigContents(app: App): Promise<Record<string, string>> {
	const adapter = app.vault.adapter;
	const cfgDir = app.vault.configDir;
	const contents: Record<string, string> = {};

	for (const name of PROTECTED_CONFIG_FILES) {
		const fullPath = `${cfgDir}/${name}`;
		if (await adapter.exists(fullPath)) {
			try {
				contents[name] = await adapter.read(fullPath);
			} catch {
				// Skip unreadable files
			}
		}
	}

	return contents;
}

function countJsonItems(raw: string | undefined): number {
	if (!raw) return 0;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (Array.isArray(parsed)) return parsed.length;
		if (typeof parsed === "object" && parsed !== null) {
			return Object.values(parsed as Record<string, unknown>).filter(Boolean).length;
		}
	} catch {
		// Ignore
	}
	return 0;
}

export async function createConfigSnapshot(
	app: App,
	settings: SyncCockpitSettings,
	reason: ConfigSnapshotMeta["reason"] = "manual"
): Promise<ConfigSnapshot> {
	await ensureDir(app, SNAPSHOT_DIR);
	const contents = await readLiveConfigContents(app);
	const files = Object.keys(contents).sort();

	const now = new Date();
	const stamp = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
	const id = `snap-${stamp}`;

	const snapshot: ConfigSnapshot = {
		id,
		createdAt: now.toISOString(),
		deviceName: settings.deviceName || "Obsidian",
		reason,
		files,
		communityPluginsCount: countJsonItems(contents["community-plugins.json"]),
		corePluginsCount: countJsonItems(contents["core-plugins.json"]),
		contents,
	};

	await app.vault.adapter.write(
		`${SNAPSHOT_DIR}/${id}.md`,
		serializeSnapshotMarkdown(snapshot)
	);

	await pruneOldSnapshots(app, settings);
	return snapshot;
}

/**
 * Takes an automatic snapshot only if live config actually differs from the latest snapshot.
 */
export async function maybeAutoSnapshot(
	app: App,
	settings: SyncCockpitSettings
): Promise<ConfigSnapshot | null> {
	const existing = await listConfigSnapshots(app);
	if (existing.length > 0) {
		const latest = await loadConfigSnapshot(app, existing[0].id);
		if (latest) {
			const live = await readLiveConfigContents(app);
			const diff = computeConfigDiff(latest.contents, live);
			const hasChanges = diff.some((d) => d.status !== "unchanged");
			if (!hasChanges) {
				return null;
			}
		}
	}
	return await createConfigSnapshot(app, settings, "auto");
}

export async function listConfigSnapshots(app: App): Promise<ConfigSnapshotMeta[]> {
	const adapter = app.vault.adapter;
	if (!(await adapter.exists(SNAPSHOT_DIR))) return [];

	const listing = await adapter.list(SNAPSHOT_DIR);
	const metas: ConfigSnapshotMeta[] = [];

	for (const path of listing.files) {
		if (!path.endsWith(".md") && !path.endsWith(".json")) continue;
		try {
			const raw = await adapter.read(path);
			const snap = parseSnapshotFile(raw);
			if (!snap?.id || !snap?.createdAt) continue;
			metas.push({
				id: snap.id,
				createdAt: snap.createdAt,
				deviceName: snap.deviceName || "Unknown",
				reason: snap.reason || "manual",
				files: snap.files || Object.keys(snap.contents || {}),
				communityPluginsCount: snap.communityPluginsCount ?? 0,
				corePluginsCount: snap.corePluginsCount ?? 0,
			});
		} catch {
			// Skip corrupt file
		}
	}

	metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	return metas;
}

export async function loadConfigSnapshot(
	app: App,
	snapshotId: string
): Promise<ConfigSnapshot | null> {
	for (const ext of ["md", "json"]) {
		const target = `${SNAPSHOT_DIR}/${snapshotId}.${ext}`;
		if (await app.vault.adapter.exists(target)) {
			try {
				const raw = await app.vault.adapter.read(target);
				return parseSnapshotFile(raw);
			} catch {
				return null;
			}
		}
	}
	return null;
}

export async function diffSnapshotWithLive(
	app: App,
	snapshotId: string
): Promise<SnapshotDiffItem[]> {
	const snap = await loadConfigSnapshot(app, snapshotId);
	if (!snap) return [];
	const live = await readLiveConfigContents(app);
	return computeConfigDiff(snap.contents, live);
}

export async function restoreConfigSnapshot(
	app: App,
	settings: SyncCockpitSettings,
	snapshotId: string,
	onlyFiles?: string[]
): Promise<number> {
	const snap = await loadConfigSnapshot(app, snapshotId);
	if (!snap) return 0;

	// Always save a safety snapshot before restoring
	await createConfigSnapshot(app, settings, "pre-restore");

	const cfgDir = app.vault.configDir;
	const targets = onlyFiles ?? Object.keys(snap.contents);
	let restored = 0;

	for (const fileName of targets) {
		if (!PROTECTED_CONFIG_FILES.includes(fileName)) continue;
		const content = snap.contents[fileName];
		if (typeof content !== "string") continue;
		await app.vault.adapter.write(`${cfgDir}/${fileName}`, content);
		restored++;
	}

	return restored;
}

async function pruneOldSnapshots(
	app: App,
	settings: SyncCockpitSettings
): Promise<void> {
	const limit = isProActive(settings)
		? settings.maxSnapshotsPro
		: settings.maxSnapshotsFree;
	const all = await listConfigSnapshots(app);
	if (all.length <= limit) return;

	const toDelete = all.slice(limit);
	for (const meta of toDelete) {
		for (const ext of ["md", "json"]) {
			const target = `${SNAPSHOT_DIR}/${meta.id}.${ext}`;
			if (await app.vault.adapter.exists(target)) {
				await app.vault.adapter.remove(target);
			}
		}
	}
}
