export type SyncPlanPreset = "standard" | "plus" | "custom";
export type LanguagePreference = "auto" | "en" | "fr";
export type CockpitTab = "preflight" | "radar" | "snapshots" | "storage";
export type DevicePlatform = "desktop" | "mobile" | "headless";
export type DeviceHealth = "active" | "quiet" | "offline";

export interface PlanLimits {
	maxVaultBytes: number;
	maxFileBytes: number;
	label: string;
}

export interface LicenseState {
	key: string;
	status: "free" | "active" | "invalid" | "expired";
	customerEmail: string;
	validatedAt: string;
	instanceId: string;
	expiresAt: string | null;
}

export interface SyncCockpitSettings {
	language: LanguagePreference;
	planPreset: SyncPlanPreset;
	customMaxVaultMB: number;
	customMaxFileMB: number;
	storageWarnPercent: number;
	storageDangerPercent: number;
	excludedFolders: string[];
	showStatusBar: boolean;
	darkCockpitStatusBar: boolean;
	// WebP compressor
	webpQuality: number;
	webpMaxWidth: number;
	webpMinSizeKB: number;
	autoCompressOnCreate: boolean; // Pro
	// Fleet radar
	radarEnabled: boolean;
	deviceId: string;
	deviceName: string;
	heartbeatIntervalMin: number;
	quietThresholdHours: number;
	offlineThresholdHours: number;
	notifySilentDevices: boolean; // Pro
	// Settings Safe (config snapshots)
	autoSnapshotOnStartup: boolean; // Pro
	maxSnapshotsFree: number;
	maxSnapshotsPro: number;
	// Monetization (Polar.sh)
	license: LicenseState;
	checkoutUrl: string;
	polarOrganizationId: string;
}

export const DEFAULT_SETTINGS: SyncCockpitSettings = {
	language: "auto",
	planPreset: "standard",
	customMaxVaultMB: 1024,
	customMaxFileMB: 5,
	storageWarnPercent: 75,
	storageDangerPercent: 90,
	excludedFolders: [".git", "_sync-cockpit", ".trash"],
	showStatusBar: true,
	darkCockpitStatusBar: true,
	webpQuality: 0.82,
	webpMaxWidth: 2048,
	webpMinSizeKB: 500,
	autoCompressOnCreate: false,
	radarEnabled: true,
	deviceId: "",
	deviceName: "",
	heartbeatIntervalMin: 5,
	quietThresholdHours: 24,
	offlineThresholdHours: 72,
	notifySilentDevices: false,
	autoSnapshotOnStartup: false,
	maxSnapshotsFree: 3,
	maxSnapshotsPro: 30,
	license: {
		key: "",
		status: "free",
		customerEmail: "",
		validatedAt: "",
		instanceId: "",
		expiresAt: null,
	},
	checkoutUrl: "https://buy.polar.sh/polar_cl_8u0Aju2eaoNQmt1WdVF4txJhxfBkJN5qYrALY14tpyo",
	polarOrganizationId: "b632da01-1a98-42d5-b72c-1e16d2e44813",
};

export interface FilenameIssue {
	path: string;
	name: string;
	reasons: string[];
	suggestedName: string;
}

export interface OversizedFile {
	path: string;
	name: string;
	size: number;
	extension: string;
	isCompressibleImage: boolean;
}

export interface OrphanAttachment {
	path: string;
	name: string;
	size: number;
	extension: string;
}

export interface ConflictFile {
	path: string;
	name: string;
	size: number;
	mtime: number;
}

export interface LargeFileEntry {
	path: string;
	name: string;
	size: number;
	extension: string;
	isCompressibleImage: boolean;
}

export interface PreflightReport {
	scannedAt: number;
	totalFiles: number;
	totalBytes: number;
	limits: PlanLimits;
	usagePercent: number;
	oversizedFiles: OversizedFile[];
	filenameIssues: FilenameIssue[];
	orphanAttachments: OrphanAttachment[];
	conflictFiles: ConflictFile[];
	largestFiles: LargeFileEntry[];
	totalOrphanBytes: number;
	compressibleImages: LargeFileEntry[];
}

export interface DeviceHeartbeat {
	deviceId: string;
	deviceName: string;
	platform: DevicePlatform;
	obsidianVersion: string;
	pluginVersion: string;
	lastSeen: string;
	fileCount: number;
	vaultBytes: number;
}

export interface DeviceRadarEntry extends DeviceHeartbeat {
	health: DeviceHealth;
	ageMinutes: number;
	isCurrentDevice: boolean;
}

export interface ConfigSnapshotMeta {
	id: string;
	createdAt: string;
	deviceName: string;
	reason: "manual" | "auto" | "pre-restore";
	files: string[];
	communityPluginsCount: number;
	corePluginsCount: number;
}

export interface ConfigSnapshot extends ConfigSnapshotMeta {
	contents: Record<string, string>;
}

export interface SnapshotDiffItem {
	file: string;
	status: "added" | "removed" | "changed" | "unchanged";
	summary: string;
}

export type ProFeature =
	| "batch-rename"
	| "batch-webp"
	| "auto-webp"
	| "batch-trash-orphans"
	| "unlimited-radar"
	| "radar-alerts"
	| "auto-snapshots"
	| "extended-snapshots"
	| "selective-restore";
