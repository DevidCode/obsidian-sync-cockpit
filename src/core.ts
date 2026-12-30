import type {
	DeviceHealth,
	PlanLimits,
	SnapshotDiffItem,
	SyncCockpitSettings,
} from "./types";

const MB = 1024 * 1024;

export const COMPRESSIBLE_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "bmp"]);
export const ATTACHMENT_EXTS = new Set([
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"svg",
	"bmp",
	"avif",
	"pdf",
	"mp3",
	"wav",
	"m4a",
	"ogg",
	"flac",
	"mp4",
	"webm",
	"mov",
	"mkv",
	"xlsx",
	"docx",
	"pptx",
	"zip",
]);

const WINDOWS_RESERVED_NAMES = new Set([
	"CON",
	"PRN",
	"AUX",
	"NUL",
	"COM1",
	"COM2",
	"COM3",
	"COM4",
	"COM5",
	"COM6",
	"COM7",
	"COM8",
	"COM9",
	"LPT1",
	"LPT2",
	"LPT3",
	"LPT4",
	"LPT5",
	"LPT6",
	"LPT7",
	"LPT8",
	"LPT9",
]);

const FORBIDDEN_CHARS_RE = /[<>:"\\|?*]/;
const CONFLICT_FILE_RE =
	/(?:\(\s*conflicted copy[^)]*\)|\.sync-conflict-\d{8}-\d{6}|\bconflict\b\s*\d*|\(\s*conflict[^)]*\))/i;

function hasControlChars(str: string): boolean {
	for (let i = 0; i < str.length; i++) {
		if (str.charCodeAt(i) < 32) return true;
	}
	return false;
}

function stripControlChars(str: string): string {
	let out = "";
	for (let i = 0; i < str.length; i++) {
		const code = str.charCodeAt(i);
		out += code < 32 ? "-" : str[i];
	}
	return out;
}

function isRecord(val: unknown): val is Record<string, unknown> {
	return typeof val === "object" && val !== null && !Array.isArray(val);
}

export function getPlanLimits(settings: Pick<SyncCockpitSettings, "planPreset" | "customMaxVaultMB" | "customMaxFileMB">): PlanLimits {
	if (settings.planPreset === "standard") {
		return {
			maxVaultBytes: 1024 * MB,
			maxFileBytes: 5 * MB,
			label: "Sync Standard (1 GB / 5 MB)",
		};
	}
	if (settings.planPreset === "plus") {
		return {
			maxVaultBytes: 10 * 1024 * MB,
			maxFileBytes: 200 * MB,
			label: "Sync Plus (10 GB / 200 MB)",
		};
	}
	const vaultMB = Math.max(10, settings.customMaxVaultMB || 1024);
	const fileMB = Math.max(1, settings.customMaxFileMB || 5);
	return {
		maxVaultBytes: vaultMB * MB,
		maxFileBytes: fileMB * MB,
		label: `Custom (${vaultMB} MB / ${fileMB} MB)`,
	};
}

export function formatBytes(bytes: number): string {
	if (bytes <= 0) return "0 B";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < 1024 * MB) return `${(bytes / MB).toFixed(1)} MB`;
	return `${(bytes / (1024 * MB)).toFixed(2)} GB`;
}

export function validateFilePath(path: string, maxPathLength = 240): string[] {
	const reasons: string[] = [];
	const segments = path.split("/");
	const fileName = segments[segments.length - 1] || "";

	if (FORBIDDEN_CHARS_RE.test(fileName) || hasControlChars(fileName)) {
		reasons.push("forbidden-chars");
	}
	if (/[ .]$/.test(fileName)) {
		reasons.push("trailing-space-or-dot");
	}
	if (/^ /.test(fileName)) {
		reasons.push("leading-space");
	}

	const dotIdx = fileName.lastIndexOf(".");
	const baseName = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
	if (WINDOWS_RESERVED_NAMES.has(baseName.toUpperCase())) {
		reasons.push("windows-reserved");
	}

	// Check parent folders for forbidden chars or trailing dots/spaces too
	for (let i = 0; i < segments.length - 1; i++) {
		const seg = segments[i];
		if (!seg) continue;
		if (FORBIDDEN_CHARS_RE.test(seg) || hasControlChars(seg) || /[ .]$/.test(seg)) {
			reasons.push("invalid-parent-folder");
			break;
		}
	}

	if (path.length > maxPathLength) {
		reasons.push("path-too-long");
	}

	return reasons;
}

export function sanitizeFileName(
	fileName: string,
	parentDirLength = 0,
	maxPathLength = 235
): string {
	const dotIdx = fileName.lastIndexOf(".");
	const hasExt = dotIdx > 0;
	let base = hasExt ? fileName.slice(0, dotIdx) : fileName;
	const ext = hasExt ? fileName.slice(dotIdx) : "";

	// Replace forbidden & control characters with a clean dash
	base = stripControlChars(base).replace(/[<>:"\\|?*]+/g, "-");
	// Collapse whitespace and trim leading/trailing spaces & dots
	base = base.replace(/\s+/g, " ").replace(/^[ .]+|[ .]+$/g, "");

	if (!base) {
		base = "untitled";
	}
	if (WINDOWS_RESERVED_NAMES.has(base.toUpperCase())) {
		base = `${base}_note`;
	}

	const cleanExt = stripControlChars(ext).replace(/[<>:"\\|?* ]+/g, "");

	// Shorten filename if full path exceeds maxPathLength
	const overhead = (parentDirLength > 0 ? parentDirLength + 1 : 0) + cleanExt.length;
	const maxBaseLen = Math.max(12, maxPathLength - overhead);
	if (base.length > maxBaseLen) {
		base = base.slice(0, maxBaseLen).replace(/[ .]+$/g, "");
		if (!base) base = "untitled";
	}

	return `${base}${cleanExt}`;
}

export function sanitizeFolderSegment(segment: string): string {
	let clean = stripControlChars(segment).replace(/[<>:"\\|?*]+/g, "-");
	clean = clean.replace(/\s+/g, " ").replace(/^[ .]+|[ .]+$/g, "");
	if (!clean) clean = "folder";
	if (WINDOWS_RESERVED_NAMES.has(clean.toUpperCase())) {
		clean = `${clean}_dir`;
	}
	return clean;
}

export function sanitizeVaultPath(
	fullPath: string,
	maxPathLength = 235
): { cleanDir: string; cleanName: string; cleanPath: string } {
	const segments = fullPath.split("/").filter((s) => s.length > 0);
	const rawName = segments.pop() || "untitled";
	const cleanFolders = segments.map((seg) => sanitizeFolderSegment(seg));
	const cleanDir = cleanFolders.join("/");
	const cleanName = sanitizeFileName(rawName, cleanDir.length, maxPathLength);
	const cleanPath = cleanDir ? `${cleanDir}/${cleanName}` : cleanName;
	return { cleanDir, cleanName, cleanPath };
}

export function isConflictFile(fileName: string): boolean {
	return CONFLICT_FILE_RE.test(fileName);
}

export function isPathExcluded(path: string, excludedFolders: string[]): boolean {
	const normalized = path.replace(/^\/+/, "");
	for (const raw of excludedFolders) {
		const folder = raw.trim().replace(/^\/+|\/+$/g, "");
		if (!folder) continue;
		if (normalized === folder || normalized.startsWith(`${folder}/`)) {
			return true;
		}
	}
	return false;
}

export function classifyDeviceStatus(
	lastSeenIso: string,
	nowMs: number,
	quietHours: number,
	offlineHours: number
): { health: DeviceHealth; ageMinutes: number } {
	const ts = Date.parse(lastSeenIso);
	if (Number.isNaN(ts)) {
		return { health: "offline", ageMinutes: Number.MAX_SAFE_INTEGER };
	}
	const ageMinutes = Math.max(0, Math.round((nowMs - ts) / 60000));
	const ageHours = ageMinutes / 60;
	if (ageHours >= offlineHours) {
		return { health: "offline", ageMinutes };
	}
	if (ageHours >= quietHours) {
		return { health: "quiet", ageMinutes };
	}
	return { health: "active", ageMinutes };
}

export function computeConfigDiff(
	snapshotContents: Record<string, string>,
	currentContents: Record<string, string>
): SnapshotDiffItem[] {
	const allFiles = Array.from(
		new Set([...Object.keys(snapshotContents), ...Object.keys(currentContents)])
	).sort();

	return allFiles.map((file) => {
		const prev = snapshotContents[file];
		const curr = currentContents[file];
		if (prev === undefined && curr !== undefined) {
			return { file, status: "added", summary: "+new" };
		}
		if (prev !== undefined && curr === undefined) {
			return { file, status: "removed", summary: "-missing" };
		}
		if (prev === curr) {
			return { file, status: "unchanged", summary: "=" };
		}

		// Friendly summary for JSON arrays (like community-plugins.json)
		try {
			const prevParsed: unknown = JSON.parse(prev);
			const currParsed: unknown = JSON.parse(curr);
			if (Array.isArray(prevParsed) && Array.isArray(currParsed)) {
				const added = currParsed.filter((x) => !prevParsed.includes(x)).length;
				const removed = prevParsed.filter((x) => !currParsed.includes(x)).length;
				return {
					file,
					status: "changed",
					summary: `+${added} / -${removed}`,
				};
			}
			if (isRecord(prevParsed) && isRecord(currParsed)) {
				const keys = new Set([
					...Object.keys(prevParsed),
					...Object.keys(currParsed),
				]);
				let changedKeys = 0;
				for (const k of keys) {
					if (JSON.stringify(prevParsed[k]) !== JSON.stringify(currParsed[k])) {
						changedKeys++;
					}
				}
				return {
					file,
					status: "changed",
					summary: `${changedKeys} key(s)`,
				};
			}
		} catch {
			// Fall back to byte delta
		}

		const delta = curr.length - prev.length;
		return {
			file,
			status: "changed",
			summary: `${delta >= 0 ? "+" : ""}${delta} chars`,
		};
	});
}

export function generateDeviceId(): string {
	const rand = Math.random().toString(36).slice(2, 10);
	const ts = Date.now().toString(36).slice(-4);
	return `dev-${ts}-${rand}`;
}

/**
 * Conservative estimate of bytes saved when converting PNG/JPEG/BMP images to WebP.
 * PNG/BMP typically shrink ~70%, JPEG ~45%.
 */
export function estimateWebpSavingsBytes(
	images: Array<{ size: number; extension: string }>
): number {
	let saved = 0;
	for (const img of images) {
		const ext = img.extension.toLowerCase();
		const ratio = ext === "png" || ext === "bmp" ? 0.68 : 0.42;
		saved += Math.round(img.size * ratio);
	}
	return saved;
}

