import { App, TFile } from "obsidian";
import { COMPRESSIBLE_IMAGE_EXTS } from "./core";
import type { SyncCockpitSettings } from "./types";

export interface CompressionOutcome {
	oldPath: string;
	newPath: string;
	oldSize: number;
	newSize: number;
	savedBytes: number;
	savedPercent: number;
	updatedNotes: number;
}

function escapeRegExp(str: string): string {
	return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getMimeType(ext: string): string {
	switch (ext.toLowerCase()) {
		case "png":
			return "image/png";
		case "jpg":
		case "jpeg":
			return "image/jpeg";
		case "bmp":
			return "image/bmp";
		default:
			return "image/png";
	}
}

async function encodeImageToWebP(
	buffer: ArrayBuffer,
	mimeType: string,
	quality: number,
	maxWidth: number
): Promise<ArrayBuffer | null> {
	const blob = new Blob([buffer], { type: mimeType });
	const objectUrl = URL.createObjectURL(blob);

	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const el = new Image();
			el.onload = () => resolve(el);
			el.onerror = () => reject(new Error("Failed to decode image for WebP conversion"));
			el.src = objectUrl;
		});

		let width = img.naturalWidth || img.width;
		let height = img.naturalHeight || img.height;
		if (width <= 0 || height <= 0) return null;

		if (maxWidth > 0 && width > maxWidth) {
			const ratio = maxWidth / width;
			width = Math.round(width * ratio);
			height = Math.round(height * ratio);
		}

		const canvas = createEl("canvas");
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext("2d");
		if (!ctx) return null;

		ctx.drawImage(img, 0, 0, width, height);

		const webpBlob = await new Promise<Blob | null>((resolve) => {
			canvas.toBlob((b) => resolve(b), "image/webp", Math.min(0.98, Math.max(0.3, quality)));
		});

		if (!webpBlob || webpBlob.type !== "image/webp") {
			return null;
		}
		return await webpBlob.arrayBuffer();
	} finally {
		URL.revokeObjectURL(objectUrl);
	}
}

/**
 * Converts a PNG/JPEG/BMP vault image to WebP using native browser <canvas> (works on desktop & mobile),
 * updates wikilinks & Markdown links in referencing notes, and trashes the original file if smaller.
 */
export async function compressVaultImageToWebP(
	app: App,
	file: TFile,
	settings: SyncCockpitSettings
): Promise<CompressionOutcome | null> {
	const ext = file.extension.toLowerCase();
	if (!COMPRESSIBLE_IMAGE_EXTS.has(ext)) return null;

	const oldPath = file.path;
	const oldName = file.name;
	const oldSize = file.stat.size;

	const originalBuffer = await app.vault.readBinary(file);
	const webpBuffer = await encodeImageToWebP(
		originalBuffer,
		getMimeType(ext),
		settings.webpQuality,
		settings.webpMaxWidth
	);

	if (!webpBuffer || webpBuffer.byteLength >= oldSize * 0.95) {
		// Skip if conversion didn't meaningfully save space
		return null;
	}

	const parentDir = file.parent?.path && file.parent.path !== "/" ? file.parent.path : "";
	const baseName = file.basename;
	let newName = `${baseName}.webp`;
	let newPath = parentDir ? `${parentDir}/${newName}` : newName;
	let idx = 2;
	while (app.vault.getAbstractFileByPath(newPath)) {
		newName = `${baseName}-${idx}.webp`;
		newPath = parentDir ? `${parentDir}/${newName}` : newName;
		idx++;
	}

	await app.vault.createBinary(newPath, webpBuffer);

	// Update links in every note referencing this image
	let updatedNotes = 0;
	const resolved = app.metadataCache.resolvedLinks;
	const referencingNotes: string[] = [];
	for (const [sourcePath, targets] of Object.entries(resolved)) {
		if (targets && targets[oldPath]) {
			referencingNotes.push(sourcePath);
		}
	}

	const encodedOldPath = encodeURI(oldPath);
	const encodedNewPath = encodeURI(newPath);
	const encodedOldName = encodeURI(oldName);
	const encodedNewName = encodeURI(newName);

	const replacements: Array<[RegExp, string]> = [
		[new RegExp(escapeRegExp(oldPath), "g"), newPath],
		[new RegExp(escapeRegExp(encodedOldPath), "g"), encodedNewPath],
		[new RegExp(escapeRegExp(oldName), "g"), newName],
		[new RegExp(escapeRegExp(encodedOldName), "g"), encodedNewName],
	];

	for (const notePath of referencingNotes) {
		const noteFile = app.vault.getAbstractFileByPath(notePath);
		if (!(noteFile instanceof TFile)) continue;
		let changed = false;
		await app.vault.process(noteFile, (content) => {
			let updated = content;
			for (const [re, rep] of replacements) {
				if (re.test(updated)) {
					updated = updated.replace(re, rep);
					changed = true;
				}
			}
			return updated;
		});
		if (changed) updatedNotes++;
	}

	// Safely trash the original image
	await app.fileManager.trashFile(file);

	const newSize = webpBuffer.byteLength;
	const savedBytes = oldSize - newSize;
	const savedPercent = Math.round((savedBytes / oldSize) * 100);

	return {
		oldPath,
		newPath,
		oldSize,
		newSize,
		savedBytes,
		savedPercent,
		updatedNotes,
	};
}
