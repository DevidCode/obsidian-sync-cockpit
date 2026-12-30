import { App, TFile } from "obsidian";
import {
	ATTACHMENT_EXTS,
	COMPRESSIBLE_IMAGE_EXTS,
	getPlanLimits,
	isConflictFile,
	isPathExcluded,
	sanitizeFileName,
	validateFilePath,
} from "./core";
import type {
	ConflictFile,
	FilenameIssue,
	LargeFileEntry,
	OrphanAttachment,
	OversizedFile,
	PreflightReport,
	SyncCockpitSettings,
} from "./types";

/**
 * Collects all attachment paths referenced by any Markdown/Canvas file via Obsidian's metadataCache.
 */
function buildReferencedTargets(app: App): Set<string> {
	const referenced = new Set<string>();

	const resolved = app.metadataCache.resolvedLinks;
	for (const sourcePath of Object.keys(resolved)) {
		const targets = resolved[sourcePath];
		if (!targets) continue;
		for (const targetPath of Object.keys(targets)) {
			referenced.add(targetPath);
		}
	}

	// Also check frontmatter & embeds directly so cover images / banner properties aren't flagged as orphans
	for (const mdFile of app.vault.getMarkdownFiles()) {
		const cache = app.metadataCache.getFileCache(mdFile);
		if (!cache) continue;

		if (cache.embeds) {
			for (const emb of cache.embeds) {
				const dest = app.metadataCache.getFirstLinkpathDest(emb.link, mdFile.path);
				if (dest) referenced.add(dest.path);
			}
		}
		if (cache.frontmatter) {
			for (const val of Object.values(cache.frontmatter)) {
				if (typeof val === "string") {
					const m = val.match(/\[\[([^\]|#]+)/);
					const raw = m ? m[1] : val;
					const dest = app.metadataCache.getFirstLinkpathDest(raw, mdFile.path);
					if (dest) referenced.add(dest.path);
				}
			}
		}
	}

	return referenced;
}

export function runPreflightScan(
	app: App,
	settings: SyncCockpitSettings
): PreflightReport {
	const limits = getPlanLimits(settings);
	const files = app.vault.getFiles();
	const referenced = buildReferencedTargets(app);

	let totalBytes = 0;
	let totalFiles = 0;
	let totalOrphanBytes = 0;

	const oversizedFiles: OversizedFile[] = [];
	const filenameIssues: FilenameIssue[] = [];
	const orphanAttachments: OrphanAttachment[] = [];
	const conflictFiles: ConflictFile[] = [];
	const allSized: LargeFileEntry[] = [];
	const compressibleImages: LargeFileEntry[] = [];

	const minCompressBytes = Math.max(50, settings.webpMinSizeKB) * 1024;

	for (const file of files) {
		if (isPathExcluded(file.path, settings.excludedFolders)) {
			continue;
		}

		totalFiles++;
		const size = file.stat.size;
		totalBytes += size;
		const ext = file.extension.toLowerCase();
		const isCompressible = COMPRESSIBLE_IMAGE_EXTS.has(ext);

		const entry: LargeFileEntry = {
			path: file.path,
			name: file.name,
			size,
			extension: ext,
			isCompressibleImage: isCompressible,
		};
		allSized.push(entry);

		if (size > limits.maxFileBytes) {
			oversizedFiles.push({
				path: file.path,
				name: file.name,
				size,
				extension: ext,
				isCompressibleImage: isCompressible,
			});
		}

		if (isCompressible && size >= minCompressBytes) {
			compressibleImages.push(entry);
		}

		const reasons = validateFilePath(file.path);
		if (reasons.length > 0) {
			const parentLen = file.parent?.path && file.parent.path !== "/" ? file.parent.path.length : 0;
			filenameIssues.push({
				path: file.path,
				name: file.name,
				reasons,
				suggestedName: sanitizeFileName(file.name, parentLen),
			});
		}

		if (isConflictFile(file.name)) {
			conflictFiles.push({
				path: file.path,
				name: file.name,
				size,
				mtime: file.stat.mtime,
			});
		}

		if (ATTACHMENT_EXTS.has(ext) && !referenced.has(file.path)) {
			orphanAttachments.push({
				path: file.path,
				name: file.name,
				size,
				extension: ext,
			});
			totalOrphanBytes += size;
		}
	}

	oversizedFiles.sort((a, b) => b.size - a.size);
	orphanAttachments.sort((a, b) => b.size - a.size);
	conflictFiles.sort((a, b) => b.mtime - a.mtime);
	allSized.sort((a, b) => b.size - a.size);
	compressibleImages.sort((a, b) => b.size - a.size);

	const usagePercent = Math.min(
		999,
		Math.round((totalBytes / limits.maxVaultBytes) * 1000) / 10
	);

	return {
		scannedAt: Date.now(),
		totalFiles,
		totalBytes,
		limits,
		usagePercent,
		oversizedFiles,
		filenameIssues,
		orphanAttachments,
		conflictFiles,
		largestFiles: allSized.slice(0, 25),
		totalOrphanBytes,
		compressibleImages,
	};
}

/**
 * Safely renames a file with an invalid filename using Obsidian's FileManager
 * so all internal links across the vault are updated automatically.
 */
export async function safeRenameFile(
	app: App,
	filePath: string
): Promise<string | null> {
	const abstract = app.vault.getAbstractFileByPath(filePath);
	if (!(abstract instanceof TFile)) return null;

	const parentDir = abstract.parent?.path && abstract.parent.path !== "/" ? abstract.parent.path : "";
	const cleanName = sanitizeFileName(abstract.name, parentDir.length);
	if (cleanName === abstract.name) return null;

	let candidate = parentDir ? `${parentDir}/${cleanName}` : cleanName;

	// Avoid collision if target already exists
	let counter = 2;
	const dotIdx = cleanName.lastIndexOf(".");
	const base = dotIdx > 0 ? cleanName.slice(0, dotIdx) : cleanName;
	const ext = dotIdx > 0 ? cleanName.slice(dotIdx) : "";
	while (app.vault.getAbstractFileByPath(candidate)) {
		const nextName = `${base}-${counter}${ext}`;
		candidate = parentDir ? `${parentDir}/${nextName}` : nextName;
		counter++;
	}

	await app.fileManager.renameFile(abstract, candidate);
	return candidate;
}

/**
 * Safely moves a file to trash via Obsidian's FileManager (respects user's trash setting).
 */
export async function safeTrashFile(app: App, filePath: string): Promise<boolean> {
	const abstract = app.vault.getAbstractFileByPath(filePath);
	if (!(abstract instanceof TFile)) return false;
	await app.fileManager.trashFile(abstract);
	return true;
}
