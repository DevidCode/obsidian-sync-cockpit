import test from "node:test";
import assert from "node:assert/strict";
import {
	classifyDeviceStatus,
	computeConfigDiff,
	estimateWebpSavingsBytes,
	formatBytes,
	getPlanLimits,
	isConflictFile,
	isPathExcluded,
	sanitizeFileName,
	sanitizeVaultPath,
	validateFilePath,
} from "../.test-dist/core.mjs";

test("getPlanLimits returns expected caps for Standard, Plus, and Custom", () => {
	const std = getPlanLimits({ planPreset: "standard", customMaxVaultMB: 500, customMaxFileMB: 2 });
	assert.equal(std.maxVaultBytes, 1024 * 1024 * 1024);
	assert.equal(std.maxFileBytes, 5 * 1024 * 1024);

	const plus = getPlanLimits({ planPreset: "plus", customMaxVaultMB: 500, customMaxFileMB: 2 });
	assert.equal(plus.maxVaultBytes, 10 * 1024 * 1024 * 1024);
	assert.equal(plus.maxFileBytes, 200 * 1024 * 1024);

	const custom = getPlanLimits({ planPreset: "custom", customMaxVaultMB: 2048, customMaxFileMB: 25 });
	assert.equal(custom.maxVaultBytes, 2048 * 1024 * 1024);
	assert.equal(custom.maxFileBytes, 25 * 1024 * 1024);
});

test("validateFilePath detects cross-OS hazards and allows valid accented names", () => {
	assert.deepEqual(validateFilePath("00_Process/REF - Réglages & sauvegardes.md"), []);
	assert.ok(validateFilePath("Notes/What? Why: Now.md").includes("forbidden-chars"));
	assert.ok(validateFilePath("Notes/trailing-dot.").includes("trailing-space-or-dot"));
	assert.ok(validateFilePath("Notes/CON.md").includes("windows-reserved"));
	assert.ok(validateFilePath("Bad:Folder/note.md").includes("invalid-parent-folder"));
	assert.ok(validateFilePath(`${"a".repeat(245)}.md`).includes("path-too-long"));
});

test("sanitizeFileName produces safe cross-OS filenames and truncates overly long paths", () => {
	assert.equal(sanitizeFileName("What? Why: *Test*.md"), "What- Why- -Test-.md");
	assert.equal(sanitizeFileName("  trailing dot. .md"), "trailing dot.md");
	assert.equal(sanitizeFileName("NUL.md"), "NUL_note.md");
	assert.equal(sanitizeFileName("???.md"), "-.md");
	const shortened = sanitizeFileName(`${"long-title-".repeat(20)}.md`, 150, 235);
	assert.ok(shortened.endsWith(".md"));
	assert.ok(150 + 1 + shortened.length <= 235);
});

test("sanitizeVaultPath cleans invalid parent folder segments and resolves all hazards", () => {
	const badPath =
		"99_Ancien_Vault/Notes de cours/03 — Chapitre 3 (le sprint — Outline / Dictate /Le sprint.md";
	assert.ok(validateFilePath(badPath).includes("invalid-parent-folder"));
	const { cleanPath } = sanitizeVaultPath(badPath);
	assert.equal(
		cleanPath,
		"99_Ancien_Vault/Notes de cours/03 — Chapitre 3 (le sprint — Outline/Dictate/Le sprint.md"
	);
	assert.deepEqual(validateFilePath(cleanPath), []);
});

test("isConflictFile matches Obsidian and Syncthing conflict naming patterns", () => {
	assert.equal(isConflictFile("Note (Conflicted copy 2026-12-30).md"), true);
	assert.equal(isConflictFile("Note.sync-conflict-20261230-142000-ABC.md"), true);
	assert.equal(isConflictFile("REF - Serveurs et sauvegardes.md"), false);
});

test("isPathExcluded filters configured directories accurately", () => {
	const excluded = [".git", "_sync-cockpit", "99_Archive"];
	assert.equal(isPathExcluded(".git/HEAD", excluded), true);
	assert.equal(isPathExcluded("_sync-cockpit/devices/pc.md", excluded), true);
	assert.equal(isPathExcluded("99_Archive/old.md", excluded), true);
	assert.equal(isPathExcluded("00_Process/note.md", excluded), false);
});

test("classifyDeviceStatus classifies active, quiet, and offline devices", () => {
	const now = Date.parse("2026-12-30T14:00:00Z");
	assert.equal(classifyDeviceStatus("2026-12-30T13:50:00Z", now, 24, 72).health, "active");
	assert.equal(classifyDeviceStatus("2026-12-29T10:00:00Z", now, 24, 72).health, "quiet");
	assert.equal(classifyDeviceStatus("2026-12-25T10:00:00Z", now, 24, 72).health, "offline");
	assert.equal(classifyDeviceStatus("not-a-date", now, 24, 72).health, "offline");
});

test("computeConfigDiff summarizes plugin array additions/removals and object key edits", () => {
	const snap = {
		"community-plugins.json": JSON.stringify(["task-cockpit", "dataview"]),
		"app.json": JSON.stringify({ tabSize: 4, spellcheck: true }),
		"hotkeys.json": JSON.stringify({}),
	};
	const live = {
		"community-plugins.json": JSON.stringify(["task-cockpit", "sync-cockpit", "linter"]),
		"app.json": JSON.stringify({ tabSize: 2, spellcheck: true }),
		"hotkeys.json": JSON.stringify({}),
	};

	const diff = computeConfigDiff(snap, live);
	const plugins = diff.find((d) => d.file === "community-plugins.json");
	const app = diff.find((d) => d.file === "app.json");
	const hotkeys = diff.find((d) => d.file === "hotkeys.json");

	assert.equal(plugins?.status, "changed");
	assert.equal(plugins?.summary, "+2 / -1");
	assert.equal(app?.status, "changed");
	assert.equal(app?.summary, "1 key(s)");
	assert.equal(hotkeys?.status, "unchanged");
});

test("formatBytes formats human-readable sizes cleanly", () => {
	assert.equal(formatBytes(0), "0 B");
	assert.equal(formatBytes(512), "512 B");
	assert.equal(formatBytes(2048), "2.0 KB");
	assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
	assert.equal(formatBytes(1.5 * 1024 * 1024 * 1024), "1.50 GB");
});

test("estimateWebpSavingsBytes returns conservative estimates by image type", () => {
	const savings = estimateWebpSavingsBytes([
		{ size: 1_000_000, extension: "png" },
		{ size: 1_000_000, extension: "jpg" },
	]);
	assert.equal(savings, 680_000 + 420_000);
	assert.equal(estimateWebpSavingsBytes([]), 0);
});
