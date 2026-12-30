import { App, Platform } from "obsidian";
import { classifyDeviceStatus, generateDeviceId, isPathExcluded } from "./core";
import type {
	DeviceHeartbeat,
	DevicePlatform,
	DeviceRadarEntry,
	SyncCockpitSettings,
} from "./types";

/**
 * Stored as .md files inside a non-dot folder so Obsidian Sync (and obsidian-headless,
 * iCloud, Syncthing, Git) syncs them out of the box even with default file-type settings.
 */
export const RADAR_DIR = "_sync-cockpit/devices";

export function detectPlatform(): DevicePlatform {
	return Platform.isMobileApp ? "mobile" : "desktop";
}

export function defaultDeviceName(): string {
	if (Platform.isIosApp) return "iPhone / iPad";
	if (Platform.isAndroidApp) return "Android";
	if (Platform.isMacOS) return "Mac";
	if (Platform.isWin) return "Windows PC";
	if (Platform.isLinux) return "Linux Desktop";
	return "Obsidian Device";
}

const LOCAL_DEVICE_ID_KEY = "sync-cockpit-device-id";
const LOCAL_DEVICE_NAME_KEY = "sync-cockpit-device-name";

export function getLocalDeviceId(): string {
	try {
		let id = window.localStorage.getItem(LOCAL_DEVICE_ID_KEY);
		if (!id) {
			id = generateDeviceId();
			window.localStorage.setItem(LOCAL_DEVICE_ID_KEY, id);
		}
		return id;
	} catch {
		return generateDeviceId();
	}
}

export function getLocalDeviceName(): string {
	try {
		let name = window.localStorage.getItem(LOCAL_DEVICE_NAME_KEY);
		if (!name) {
			name = defaultDeviceName();
			window.localStorage.setItem(LOCAL_DEVICE_NAME_KEY, name);
		}
		return name;
	} catch {
		return defaultDeviceName();
	}
}

export function setLocalDeviceName(name: string): void {
	try {
		window.localStorage.setItem(LOCAL_DEVICE_NAME_KEY, name.trim() || defaultDeviceName());
	} catch {
		// Ignore storage errors
	}
}

export function ensureDeviceIdentity(settings: SyncCockpitSettings): boolean {
	// Always resolve identity from device-local storage so Obsidian Sync never
	// overwrites a phone's deviceId/name with a desktop's data.json.
	settings.deviceId = getLocalDeviceId();
	settings.deviceName = getLocalDeviceName();
	return false;
}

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

function serializeHeartbeatMarkdown(payload: DeviceHeartbeat): string {
	return [
		"---",
		`deviceId: ${JSON.stringify(payload.deviceId)}`,
		`deviceName: ${JSON.stringify(payload.deviceName)}`,
		`platform: ${JSON.stringify(payload.platform)}`,
		`lastSeen: ${JSON.stringify(payload.lastSeen)}`,
		"---",
		"",
		"```json",
		JSON.stringify(payload, null, 2),
		"```",
		"",
	].join("\n");
}

function parseHeartbeatFile(raw: string): Partial<DeviceHeartbeat> | null {
	const trimmed = raw.trim();
	// Support both .md (fenced json block) and legacy .json files
	if (trimmed.startsWith("{")) {
		try {
			return JSON.parse(trimmed) as Partial<DeviceHeartbeat>;
		} catch {
			return null;
		}
	}
	const match = raw.match(/```json\s*([\s\S]*?)```/);
	if (match) {
		try {
			return JSON.parse(match[1]) as Partial<DeviceHeartbeat>;
		} catch {
			return null;
		}
	}
	return null;
}

export async function writeDeviceHeartbeat(
	app: App,
	settings: SyncCockpitSettings,
	pluginVersion: string
): Promise<DeviceHeartbeat> {
	ensureDeviceIdentity(settings);
	await ensureDir(app, RADAR_DIR);

	const files = app.vault
		.getFiles()
		.filter((f) => !isPathExcluded(f.path, settings.excludedFolders));
	let vaultBytes = 0;
	for (const f of files) {
		vaultBytes += f.stat.size;
	}

	const payload: DeviceHeartbeat = {
		deviceId: settings.deviceId,
		deviceName: settings.deviceName,
		platform: detectPlatform(),
		obsidianVersion:
			(window as unknown as { app?: { version?: string } })?.app?.version || "1.x",
		pluginVersion,
		lastSeen: new Date().toISOString(),
		fileCount: files.length,
		vaultBytes,
	};

	const safeId = settings.deviceId.replace(/[^a-zA-Z0-9_-]/g, "_");
	const targetPath = `${RADAR_DIR}/${safeId}.md`;
	await app.vault.adapter.write(targetPath, serializeHeartbeatMarkdown(payload));
	return payload;
}

export async function readDeviceFleet(
	app: App,
	settings: SyncCockpitSettings
): Promise<DeviceRadarEntry[]> {
	const adapter = app.vault.adapter;
	if (!(await adapter.exists(RADAR_DIR))) {
		return [];
	}

	const listing = await adapter.list(RADAR_DIR);
	const nowMs = Date.now();
	const entries: DeviceRadarEntry[] = [];

	for (const filePath of listing.files) {
		if (!filePath.endsWith(".md") && !filePath.endsWith(".json")) continue;
		try {
			const raw = await adapter.read(filePath);
			const parsed = parseHeartbeatFile(raw);
			if (!parsed?.deviceId || !parsed?.lastSeen) continue;

			const { health, ageMinutes } = classifyDeviceStatus(
				parsed.lastSeen,
				nowMs,
				settings.quietThresholdHours,
				settings.offlineThresholdHours
			);

			entries.push({
				deviceId: parsed.deviceId,
				deviceName: parsed.deviceName || parsed.deviceId,
				platform: parsed.platform || "desktop",
				obsidianVersion: parsed.obsidianVersion || "?",
				pluginVersion: parsed.pluginVersion || "?",
				lastSeen: parsed.lastSeen,
				fileCount: parsed.fileCount ?? 0,
				vaultBytes: parsed.vaultBytes ?? 0,
				health,
				ageMinutes,
				isCurrentDevice: parsed.deviceId === settings.deviceId,
			});
		} catch {
			// Ignore malformed heartbeat files
		}
	}

	// Sort: current device first, then offline/quiet alerts, then most recently seen
	const weight = { offline: 0, quiet: 1, active: 2 };
	entries.sort((a, b) => {
		if (a.isCurrentDevice !== b.isCurrentDevice) return a.isCurrentDevice ? -1 : 1;
		if (weight[a.health] !== weight[b.health]) return weight[a.health] - weight[b.health];
		return a.ageMinutes - b.ageMinutes;
	});

	return entries;
}

export async function removeDeviceHeartbeat(
	app: App,
	deviceId: string
): Promise<boolean> {
	const adapter = app.vault.adapter;
	if (!(await adapter.exists(RADAR_DIR))) return false;
	const safeId = deviceId.replace(/[^a-zA-Z0-9_-]/g, "_");
	for (const ext of ["md", "json"]) {
		const target = `${RADAR_DIR}/${safeId}.${ext}`;
		if (await adapter.exists(target)) {
			await adapter.remove(target);
			return true;
		}
	}
	return false;
}

/**
 * Generates a one-liner cron script so an `obsidian-headless` Linux server
 * also appears on the Sync Cockpit Fleet Radar (written as .md for universal Obsidian Sync).
 */
export function buildHeadlessHeartbeatSnippet(): string {
	return [
		"# Run every 15 min via crontab on your obsidian-headless Linux server:",
		'VAULT="/path/to/your/vault"',
		'HOST="$(hostname -s)"',
		'NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"',
		'FILES=$(find "$VAULT" -path "*/.git" -prune -o -path "*/_sync-cockpit" -prune -o -type f -print | wc -l)',
		'BYTES=$(du -sb --exclude=.git --exclude=_sync-cockpit "$VAULT" | cut -f1)',
		'mkdir -p "$VAULT/_sync-cockpit/devices"',
		'cat <<EOF > "$VAULT/_sync-cockpit/devices/headless-$HOST.md"',
		"---",
		'deviceId: "headless-$HOST"',
		'deviceName: "$HOST (Headless)"',
		'platform: "headless"',
		'lastSeen: "$NOW"',
		"---",
		"",
		'```json',
		'{"deviceId":"headless-$HOST","deviceName":"$HOST (Headless)","platform":"headless","obsidianVersion":"obsidian-headless","pluginVersion":"1.0.0","lastSeen":"$NOW","fileCount":$FILES,"vaultBytes":$BYTES}',
		'```',
		"EOF",
	].join("\n");
}
