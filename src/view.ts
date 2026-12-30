import { App, ItemView, Modal, Notice, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import { estimateWebpSavingsBytes, formatBytes } from "./core";
import { compressVaultImageToWebP } from "./compressor";
import { t, type TranslationKey } from "./i18n";
import { canUseFeature, isProActive } from "./license";
import { safeRenameFile, safeTrashFile } from "./preflight";
import {
	buildHeadlessHeartbeatSnippet,
	readDeviceFleet,
	removeDeviceHeartbeat,
	writeDeviceHeartbeat,
} from "./radar";
import {
	createConfigSnapshot,
	diffSnapshotWithLive,
	listConfigSnapshots,
	restoreConfigSnapshot,
} from "./snapshots";
import type {
	CockpitTab,
	ConfigSnapshotMeta,
	DeviceRadarEntry,
	PreflightReport,
	ProFeature,
	SnapshotDiffItem,
} from "./types";
import type SyncCockpitPlugin from "../main";

export const VIEW_TYPE_SYNC_COCKPIT = "sync-cockpit-view";

export class SyncCockpitView extends ItemView {
	private plugin: SyncCockpitPlugin;
	private activeTab: CockpitTab = "preflight";
	private fleet: DeviceRadarEntry[] = [];
	private snapshots: ConfigSnapshotMeta[] = [];
	private expandedDiffId: string | null = null;
	private expandedDiffItems: SnapshotDiffItem[] = [];
	private isBusy = false;
	private storageSort: "size-desc" | "size-asc" | "ext-asc" | "name-asc" | "path-asc" = "size-desc";
	private storageExtFilter = "all";
	private storageLimit = 25;

	constructor(leaf: WorkspaceLeaf, plugin: SyncCockpitPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_SYNC_COCKPIT;
	}

	getDisplayText(): string {
		return t(this.plugin.settings.language, "pluginName");
	}

	getIcon(): string {
		return "gauge";
	}

	async onOpen(): Promise<void> {
		await this.refreshData();
		this.render();
	}

	async onClose(): Promise<void> {
		this.contentEl.empty();
	}

	async refreshData(runScan = true): Promise<void> {
		if (runScan || !this.plugin.lastReport) {
			this.plugin.runScan();
		}
		this.fleet = await readDeviceFleet(this.app, this.plugin.settings);
		this.snapshots = await listConfigSnapshots(this.app);
	}

	private tr(key: TranslationKey, vars?: Record<string, string | number>): string {
		return t(this.plugin.settings.language, key, vars);
	}

	private requirePro(feature: ProFeature): boolean {
		if (canUseFeature(this.plugin.settings, feature)) {
			return true;
		}
		new ProUpgradeModal(this.app, this.plugin, this.fleet).open();
		return false;
	}

	private async openVaultFile(path: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (file instanceof TFile) {
			await this.app.workspace.getLeaf(false).openFile(file);
		}
	}

	private formatAge(ageMinutes: number): string {
		if (ageMinutes < 1) return this.tr("seenJustNow");
		if (ageMinutes < 60) return this.tr("seenAgoMin", { n: ageMinutes });
		if (ageMinutes < 60 * 48) {
			return this.tr("seenAgoHours", { n: Math.round(ageMinutes / 60) });
		}
		return this.tr("seenAgoDays", { n: Math.round(ageMinutes / (60 * 24)) });
	}

	render(): void {
		const container = this.contentEl;
		container.empty();
		container.addClass("sync-cockpit-root");

		const report = this.plugin.lastReport;
		const pro = isProActive(this.plugin.settings);

		// --- Top header ---
		const header = container.createDiv({ cls: "sc-header" });
		const titleWrap = header.createDiv({ cls: "sc-title-wrap" });
		const iconEl = titleWrap.createSpan({ cls: "sc-header-icon" });
		setIcon(iconEl, "gauge");
		titleWrap.createEl("h2", { text: this.tr("pluginName"), cls: "sc-title" });
		titleWrap.createSpan({
			text: pro ? this.tr("proBadge") : this.tr("freeBadge"),
			cls: pro ? "sc-badge sc-badge-pro" : "sc-badge sc-badge-free",
		});

		const actions = header.createDiv({ cls: "sc-header-actions" });
		const rescanBtn = actions.createEl("button", {
			text: this.isBusy ? this.tr("scanning") : this.tr("rescan"),
			cls: "mod-cta sc-btn",
		});
		rescanBtn.disabled = this.isBusy;
		rescanBtn.addEventListener("click", async () => {
			this.isBusy = true;
			this.render();
			await this.refreshData(true);
			this.isBusy = false;
			this.render();
		});

		// --- Tabs ---
		const nav = container.createDiv({ cls: "sc-tabs" });
		const issueCount = report
			? report.oversizedFiles.length +
				report.filenameIssues.length +
				report.conflictFiles.length
			: 0;
		const silentDevices = this.fleet.filter((d) => d.health !== "active").length;

		const tabs: Array<{ id: CockpitTab; icon: string; label: string; badge?: number; alert?: boolean }> = [
			{ id: "preflight", icon: "shield-check", label: this.tr("tabPreflight"), badge: issueCount, alert: issueCount > 0 },
			{ id: "radar", icon: "radar", label: this.tr("tabRadar"), badge: silentDevices || this.fleet.length, alert: silentDevices > 0 },
			{ id: "snapshots", icon: "archive", label: this.tr("tabSnapshots"), badge: this.snapshots.length },
			{ id: "storage", icon: "hard-drive", label: this.tr("tabStorage") },
		];

		for (const tab of tabs) {
			const btn = nav.createEl("button", {
				cls: `sc-tab ${this.activeTab === tab.id ? "is-active" : ""}`,
			});
			const ico = btn.createSpan({ cls: "sc-tab-icon" });
			setIcon(ico, tab.icon);
			btn.createSpan({ text: tab.label });
			if (tab.badge && tab.badge > 0) {
				btn.createSpan({
					text: String(tab.badge),
					cls: `sc-tab-pill ${tab.alert ? "is-alert" : ""}`,
				});
			}
			btn.addEventListener("click", () => {
				this.activeTab = tab.id;
				this.render();
			});
		}

		// --- Tab body ---
		const body = container.createDiv({ cls: "sc-body" });
		if (!report) {
			body.createDiv({ text: this.tr("scanning"), cls: "sc-empty" });
			return;
		}

		switch (this.activeTab) {
			case "preflight":
				this.renderPreflightTab(body, report);
				break;
			case "radar":
				this.renderRadarTab(body);
				break;
			case "snapshots":
				this.renderSnapshotsTab(body);
				break;
			case "storage":
				this.renderStorageTab(body, report);
				break;
		}
	}

	private renderPreflightTab(parent: HTMLElement, report: PreflightReport): void {
		const { settings } = this.plugin;
		const usageState =
			report.usagePercent >= settings.storageDangerPercent
				? "danger"
				: report.usagePercent >= settings.storageWarnPercent
					? "warn"
					: "ok";

		// KPI strip
		const grid = parent.createDiv({ cls: "sc-kpi-grid" });
		this.createKpiCard(
			grid,
			this.tr("cardBudget"),
			`${report.usagePercent}%`,
			`${formatBytes(report.totalBytes)} / ${formatBytes(report.limits.maxVaultBytes)}`,
			usageState
		);
		this.createKpiCard(
			grid,
			this.tr("cardOversized"),
			String(report.oversizedFiles.length),
			`> ${formatBytes(report.limits.maxFileBytes)}`,
			report.oversizedFiles.length > 0 ? "danger" : "ok"
		);
		this.createKpiCard(
			grid,
			this.tr("cardFilenames"),
			String(report.filenameIssues.length),
			"Win / macOS / iOS",
			report.filenameIssues.length > 0 ? "danger" : "ok"
		);
		this.createKpiCard(
			grid,
			this.tr("cardConflicts"),
			String(report.conflictFiles.length),
			this.tr("syncCopiesSub"),
			report.conflictFiles.length > 0 ? "warn" : "ok"
		);
		this.createKpiCard(
			grid,
			this.tr("cardOrphans"),
			String(report.orphanAttachments.length),
			formatBytes(report.totalOrphanBytes),
			report.orphanAttachments.length > 0 ? "warn" : "ok"
		);

		const totalHazards =
			report.oversizedFiles.length +
			report.filenameIssues.length +
			report.conflictFiles.length;

		if (totalHazards === 0) {
			const clearBox = parent.createDiv({ cls: "sc-all-clear" });
			clearBox.createEl("div", { text: this.tr("allClearTitle"), cls: "sc-all-clear-title" });
			clearBox.createEl("div", { text: this.tr("allClearDesc"), cls: "sc-all-clear-desc" });
		}

		// 1. Oversized files
		if (report.oversizedFiles.length > 0) {
			const sec = this.createSection(parent, this.tr("secOversized"), report.oversizedFiles.length, "danger");
			for (const item of report.oversizedFiles) {
				const row = sec.createDiv({ cls: "sc-row" });
				const info = row.createDiv({ cls: "sc-row-info" });
				info.createDiv({ text: item.name, cls: "sc-row-title" });
				info.createDiv({ text: `${item.path} · ${formatBytes(item.size)}`, cls: "sc-row-sub" });

				const btns = row.createDiv({ cls: "sc-row-actions" });
				if (item.isCompressibleImage) {
					const compBtn = btns.createEl("button", { text: this.tr("compressWebp"), cls: "sc-btn" });
					compBtn.addEventListener("click", async () => {
						await this.handleSingleCompress(item.path);
					});
				}
				const openBtn = btns.createEl("button", { text: this.tr("openFile"), cls: "sc-btn" });
				openBtn.addEventListener("click", () => this.openVaultFile(item.path));
			}
		}

		// 2. Filename hazards
		if (report.filenameIssues.length > 0) {
			const sec = this.createSection(parent, this.tr("secFilenames"), report.filenameIssues.length, "danger");
			const batchBar = sec.createDiv({ cls: "sc-batch-bar" });
			const batchBtn = batchBar.createEl("button", {
				text: this.tr("batchRenamePro", { n: report.filenameIssues.length }),
				cls: "sc-btn mod-cta",
			});
			batchBtn.addEventListener("click", async () => {
				if (!this.requirePro("batch-rename")) return;
				let count = 0;
				for (const issue of report.filenameIssues) {
					const renamed = await safeRenameFile(this.app, issue.path);
					if (renamed) count++;
				}
				new Notice(this.tr("batchRenamedNotice", { n: count }));
				await this.refreshData(true);
				this.render();
			});

			for (const issue of report.filenameIssues) {
				const row = sec.createDiv({ cls: "sc-row" });
				const info = row.createDiv({ cls: "sc-row-info" });
				info.createDiv({ text: issue.name, cls: "sc-row-title" });
				const reasonLabels = issue.reasons
					.map((r) => this.tr(r as TranslationKey))
					.join(" · ");
				info.createDiv({
					text: `${issue.path} — ${reasonLabels} → ${issue.suggestedName}`,
					cls: "sc-row-sub",
				});

				const btns = row.createDiv({ cls: "sc-row-actions" });
				const fixBtn = btns.createEl("button", { text: this.tr("fixRename"), cls: "sc-btn" });
				fixBtn.addEventListener("click", async () => {
					const newPath = await safeRenameFile(this.app, issue.path);
					if (newPath) {
						new Notice(this.tr("renamedNotice", { name: newPath.split("/").pop() || newPath }));
						await this.refreshData(true);
						this.render();
					}
				});
				const openBtn = btns.createEl("button", { text: this.tr("openFile"), cls: "sc-btn" });
				openBtn.addEventListener("click", () => this.openVaultFile(issue.path));
			}
		}

		// 3. Conflict files
		if (report.conflictFiles.length > 0) {
			const sec = this.createSection(parent, this.tr("secConflicts"), report.conflictFiles.length, "warn");
			for (const cf of report.conflictFiles) {
				const row = sec.createDiv({ cls: "sc-row" });
				const info = row.createDiv({ cls: "sc-row-info" });
				info.createDiv({ text: cf.name, cls: "sc-row-title" });
				info.createDiv({ text: `${cf.path} · ${formatBytes(cf.size)}`, cls: "sc-row-sub" });

				const btns = row.createDiv({ cls: "sc-row-actions" });
				const openBtn = btns.createEl("button", { text: this.tr("openFile"), cls: "sc-btn" });
				openBtn.addEventListener("click", () => this.openVaultFile(cf.path));
				const trashBtn = btns.createEl("button", { text: this.tr("trashFile"), cls: "sc-btn" });
				trashBtn.addEventListener("click", async () => {
					if (await safeTrashFile(this.app, cf.path)) {
						new Notice(this.tr("trashedNotice", { name: cf.name }));
						await this.refreshData(true);
						this.render();
					}
				});
			}
		}

		// 4. Orphan attachments
		if (report.orphanAttachments.length > 0) {
			const sec = this.createSection(
				parent,
				`${this.tr("secOrphans")} (${formatBytes(report.totalOrphanBytes)})`,
				report.orphanAttachments.length,
				"warn"
			);
			const batchBar = sec.createDiv({ cls: "sc-batch-bar" });
			const batchTrash = batchBar.createEl("button", {
				text: this.tr("batchTrashOrphansPro", {
					n: report.orphanAttachments.length,
					size: formatBytes(report.totalOrphanBytes),
				}),
				cls: "sc-btn mod-cta",
			});
			batchTrash.addEventListener("click", async () => {
				if (!this.requirePro("batch-trash-orphans")) return;
				let count = 0;
				let freed = 0;
				for (const orph of report.orphanAttachments) {
					if (await safeTrashFile(this.app, orph.path)) {
						count++;
						freed += orph.size;
					}
				}
				new Notice(
					this.tr("batchTrashedNotice", { n: count, saved: formatBytes(freed) })
				);
				await this.refreshData(true);
				this.render();
			});

			for (const orph of report.orphanAttachments.slice(0, 30)) {
				const row = sec.createDiv({ cls: "sc-row" });
				const info = row.createDiv({ cls: "sc-row-info" });
				info.createDiv({ text: orph.name, cls: "sc-row-title" });
				info.createDiv({ text: `${orph.path} · ${formatBytes(orph.size)}`, cls: "sc-row-sub" });

				const btns = row.createDiv({ cls: "sc-row-actions" });
				const openBtn = btns.createEl("button", { text: this.tr("openFile"), cls: "sc-btn" });
				openBtn.addEventListener("click", () => this.openVaultFile(orph.path));
				const trashBtn = btns.createEl("button", { text: this.tr("trashFile"), cls: "sc-btn" });
				trashBtn.addEventListener("click", async () => {
					if (await safeTrashFile(this.app, orph.path)) {
						new Notice(this.tr("trashedNotice", { name: orph.name }));
						await this.refreshData(true);
						this.render();
					}
				});
			}
		}
	}

	private renderRadarTab(parent: HTMLElement): void {
		const head = parent.createDiv({ cls: "sc-section-head" });
		head.createEl("h3", { text: this.tr("radarTitle") });
		const btns = head.createDiv({ cls: "sc-row-actions" });

		const pulseBtn = btns.createEl("button", { text: this.tr("pulseNow"), cls: "sc-btn mod-cta" });
		pulseBtn.addEventListener("click", async () => {
			await writeDeviceHeartbeat(this.app, this.plugin.settings, this.plugin.manifest.version);
			await this.plugin.saveSettings();
			await this.refreshData(false);
			this.render();
		});

		const headlessBtn = btns.createEl("button", {
			text: this.tr("copyHeadlessScript"),
			cls: "sc-btn",
		});
		headlessBtn.addEventListener("click", async () => {
			await navigator.clipboard.writeText(buildHeadlessHeartbeatSnippet());
			new Notice(this.tr("headlessScriptCopied"));
		});

		parent.createDiv({ text: this.tr("radarDesc"), cls: "sc-muted" });

		if (this.fleet.length === 0) {
			parent.createDiv({ text: this.tr("radarEmpty"), cls: "sc-empty" });
			return;
		}

		const pro = isProActive(this.plugin.settings);
		const visible = pro ? this.fleet : this.fleet.slice(0, 2);
		const hiddenCount = this.fleet.length - visible.length;

		const list = parent.createDiv({ cls: "sc-list" });
		for (const dev of visible) {
			const row = list.createDiv({ cls: `sc-row sc-device-${dev.health}` });
			const info = row.createDiv({ cls: "sc-row-info" });

			const titleLine = info.createDiv({ cls: "sc-row-title sc-device-title" });
			titleLine.createSpan({ cls: `sc-dot sc-dot-${dev.health}` });
			titleLine.createSpan({ text: dev.deviceName });
			if (dev.isCurrentDevice) {
				titleLine.createSpan({ text: this.tr("currentDeviceTag"), cls: "sc-tag" });
			}
			titleLine.createSpan({ text: dev.platform, cls: "sc-tag sc-tag-muted" });

			const healthLabel =
				dev.health === "active"
					? this.tr("deviceActive")
					: dev.health === "quiet"
						? this.tr("deviceQuiet")
						: this.tr("deviceOffline");

			info.createDiv({
				text: `${healthLabel} · ${this.formatAge(dev.ageMinutes)} · ${dev.fileCount} ${this.tr("filesUnit")} (${formatBytes(dev.vaultBytes)})`,
				cls: "sc-row-sub",
			});

			if (!dev.isCurrentDevice) {
				const devActions = row.createDiv({ cls: "sc-row-actions" });
				const remBtn = devActions.createEl("button", {
					text: this.tr("removeDevice"),
					cls: "sc-btn",
				});
				remBtn.addEventListener("click", async () => {
					if (await removeDeviceHeartbeat(this.app, dev.deviceId)) {
						new Notice(this.tr("deviceRemovedNotice", { name: dev.deviceName }));
						await this.refreshData(false);
						this.render();
					}
				});
			}
		}

		if (hiddenCount > 0) {
			const hiddenNames = this.fleet
				.slice(2)
				.map((d) => d.deviceName)
				.join(", ");
			const banner = parent.createDiv({ cls: "sc-pro-banner sc-pro-banner-row" });
			banner.createSpan({
				text: this.tr("radarFreeLimit", { hidden: hiddenCount, names: hiddenNames }),
			});
			const unlockBtn = banner.createEl("button", {
				text: this.tr("unlockPro"),
				cls: "sc-btn mod-cta",
			});
			unlockBtn.addEventListener("click", () => {
				new ProUpgradeModal(this.app, this.plugin, this.fleet).open();
			});
		}
	}

	private renderSnapshotsTab(parent: HTMLElement): void {
		const head = parent.createDiv({ cls: "sc-section-head" });
		head.createEl("h3", { text: this.tr("snapshotsTitle") });

		const snapBtn = head.createEl("button", {
			text: this.tr("takeSnapshotBtn"),
			cls: "sc-btn mod-cta",
		});
		snapBtn.addEventListener("click", async () => {
			const snap = await createConfigSnapshot(this.app, this.plugin.settings, "manual");
			new Notice(this.tr("snapshotCreated", { n: snap.files.length }));
			await this.refreshData(false);
			this.render();
		});

		parent.createDiv({ text: this.tr("snapshotsDesc"), cls: "sc-muted" });

		if (this.snapshots.length === 0) {
			parent.createDiv({ text: this.tr("noSnapshots"), cls: "sc-empty" });
			return;
		}

		const list = parent.createDiv({ cls: "sc-list" });
		for (const snap of this.snapshots) {
			const card = list.createDiv({ cls: "sc-snapshot-card" });
			const row = card.createDiv({ cls: "sc-row" });
			const info = row.createDiv({ cls: "sc-row-info" });

			const dateStr = new Date(snap.createdAt).toLocaleString();
			info.createDiv({ text: `${dateStr} · ${snap.deviceName}`, cls: "sc-row-title" });
			info.createDiv({
				text: `${snap.reason} · ${snap.files.length} files · ${snap.communityPluginsCount} community plugins · ${snap.corePluginsCount} core plugins`,
				cls: "sc-row-sub",
			});

			const btns = row.createDiv({ cls: "sc-row-actions" });
			const cmpBtn = btns.createEl("button", { text: this.tr("compareNow"), cls: "sc-btn" });
			cmpBtn.addEventListener("click", async () => {
				if (this.expandedDiffId === snap.id) {
					this.expandedDiffId = null;
					this.expandedDiffItems = [];
				} else {
					this.expandedDiffId = snap.id;
					this.expandedDiffItems = await diffSnapshotWithLive(this.app, snap.id);
				}
				this.render();
			});

			const restoreBtn = btns.createEl("button", { text: this.tr("restoreAll"), cls: "sc-btn" });
			restoreBtn.addEventListener("click", async () => {
				await restoreConfigSnapshot(this.app, this.plugin.settings, snap.id);
				new Notice(this.tr("snapshotRestored"), 7000);
				await this.refreshData(false);
				this.render();
			});

			if (this.expandedDiffId === snap.id) {
				const diffBox = card.createDiv({ cls: "sc-diff-box" });
				diffBox.createDiv({ text: this.tr("diffTitle"), cls: "sc-diff-title" });
				const changed = this.expandedDiffItems.filter((d) => d.status !== "unchanged");
				if (changed.length === 0) {
					diffBox.createDiv({ text: this.tr("diffUnchanged"), cls: "sc-muted" });
				} else {
					for (const item of changed) {
						const dRow = diffBox.createDiv({ cls: "sc-diff-row" });
						dRow.createSpan({
							text: `${item.file} (${item.status}: ${item.summary})`,
							cls: `sc-diff-${item.status}`,
						});
						const selBtn = dRow.createEl("button", {
							text: this.tr("restoreSelectivePro"),
							cls: "sc-btn sc-btn-xs",
						});
						selBtn.addEventListener("click", async () => {
							if (!this.requirePro("selective-restore")) return;
							await restoreConfigSnapshot(this.app, this.plugin.settings, snap.id, [item.file]);
							new Notice(this.tr("snapshotRestored"), 6000);
							this.expandedDiffItems = await diffSnapshotWithLive(this.app, snap.id);
							this.render();
						});
					}
				}
			}
		}
	}

	private renderStorageTab(parent: HTMLElement, report: PreflightReport): void {
		const meterBox = parent.createDiv({ cls: "sc-meter-box" });
		meterBox.createDiv({
			text: this.tr("storageSummary", {
				used: formatBytes(report.totalBytes),
				limit: formatBytes(report.limits.maxVaultBytes),
				pct: report.usagePercent,
			}),
			cls: "sc-row-title",
		});

		const bar = meterBox.createDiv({ cls: "sc-meter-track" });
		const fill = bar.createDiv({ cls: "sc-meter-fill" });
		fill.style.width = `${Math.min(100, report.usagePercent)}%`;
		if (report.usagePercent >= this.plugin.settings.storageDangerPercent) {
			fill.addClass("is-danger");
		} else if (report.usagePercent >= this.plugin.settings.storageWarnPercent) {
			fill.addClass("is-warn");
		}

		if (this.plugin.settings.planPreset === "standard") {
			meterBox.createDiv({ text: this.tr("storageHintStandard"), cls: "sc-muted" });
		}

		const estImgSavings = estimateWebpSavingsBytes(report.compressibleImages);
		const orphanPaths = new Set(report.orphanAttachments.map((o) => o.path));
		const nonOrphanImages = report.compressibleImages.filter((i) => !orphanPaths.has(i.path));
		const totalReclaimable =
			estimateWebpSavingsBytes(nonOrphanImages) + report.totalOrphanBytes;
		if (!isProActive(this.plugin.settings) && totalReclaimable > 512 * 1024) {
			const roiBanner = meterBox.createDiv({ cls: "sc-pro-banner sc-pro-banner-row" });
			roiBanner.createSpan({
				text: this.tr("storageRoiCallout", {
					est: formatBytes(totalReclaimable),
					imgCount: report.compressibleImages.length,
					orphanCount: report.orphanAttachments.length,
				}),
			});
			const unlockBtn = roiBanner.createEl("button", {
				text: this.tr("unlockPro"),
				cls: "sc-btn mod-cta",
			});
			unlockBtn.addEventListener("click", () => {
				new ProUpgradeModal(this.app, this.plugin, this.fleet).open();
			});
		}

		// Compressible large images
		const compSec = this.createSection(
			parent,
			this.tr("compressibleTitle"),
			report.compressibleImages.length,
			report.compressibleImages.length > 0 ? "warn" : "ok"
		);

		if (report.compressibleImages.length === 0) {
			compSec.createDiv({
				text: this.tr("noCompressible", { kb: this.plugin.settings.webpMinSizeKB }),
				cls: "sc-muted",
			});
		} else {
			const batchBar = compSec.createDiv({ cls: "sc-batch-bar" });
			const batchWebpBtn = batchBar.createEl("button", {
				text: this.tr("batchWebpPro", {
					n: report.compressibleImages.length,
					est: formatBytes(estImgSavings),
				}),
				cls: "sc-btn mod-cta",
			});
			batchWebpBtn.addEventListener("click", async () => {
				if (!this.requirePro("batch-webp")) return;
				let count = 0;
				let totalSaved = 0;
				for (const img of report.compressibleImages) {
					const f = this.app.vault.getAbstractFileByPath(img.path);
					if (!(f instanceof TFile)) continue;
					const res = await compressVaultImageToWebP(this.app, f, this.plugin.settings);
					if (res) {
						count++;
						totalSaved += res.savedBytes;
					}
				}
				new Notice(
					this.tr("batchCompressedNotice", { n: count, saved: formatBytes(totalSaved) })
				);
				await this.refreshData(true);
				this.render();
			});

			for (const img of report.compressibleImages.slice(0, 20)) {
				const row = compSec.createDiv({ cls: "sc-row" });
				const info = row.createDiv({ cls: "sc-row-info" });
				info.createDiv({ text: img.name, cls: "sc-row-title" });
				info.createDiv({ text: `${img.path} · ${formatBytes(img.size)}`, cls: "sc-row-sub" });

				const btns = row.createDiv({ cls: "sc-row-actions" });
				const cBtn = btns.createEl("button", { text: this.tr("compressWebp"), cls: "sc-btn" });
				cBtn.addEventListener("click", async () => {
					await this.handleSingleCompress(img.path);
				});
				const openBtn = btns.createEl("button", { text: this.tr("openFile"), cls: "sc-btn" });
				openBtn.addEventListener("click", () => this.openVaultFile(img.path));
			}
		}

		// Top largest files with sort & extension filter
		const exts = Array.from(
			new Set(report.largestFiles.map((f) => f.extension || "(none)"))
		).sort();

		const filtered = report.largestFiles.filter((f) =>
			this.storageExtFilter === "all"
				? true
				: (f.extension || "(none)") === this.storageExtFilter
		);

		const sorted = [...filtered].sort((a, b) => {
			switch (this.storageSort) {
				case "size-asc":
					return a.size - b.size;
				case "ext-asc":
					return (a.extension || "").localeCompare(b.extension || "") || b.size - a.size;
				case "name-asc":
					return a.name.localeCompare(b.name);
				case "path-asc":
					return a.path.localeCompare(b.path);
				case "size-desc":
				default:
					return b.size - a.size;
			}
		});

		const shown = sorted.slice(0, this.storageLimit);
		const largeSec = this.createSection(parent, this.tr("secLargest"), filtered.length, "ok");

		const controls = largeSec.createDiv({ cls: "sc-controls-bar" });

		const sortSel = controls.createEl("select", { cls: "dropdown sc-select" });
		const sortOptions: Array<[typeof this.storageSort, TranslationKey]> = [
			["size-desc", "sortSizeDesc"],
			["size-asc", "sortSizeAsc"],
			["ext-asc", "sortExtAsc"],
			["name-asc", "sortNameAsc"],
			["path-asc", "sortPathAsc"],
		];
		for (const [val, key] of sortOptions) {
			const opt = sortSel.createEl("option", { value: val, text: this.tr(key) });
			if (val === this.storageSort) opt.selected = true;
		}
		sortSel.addEventListener("change", () => {
			this.storageSort = sortSel.value as typeof this.storageSort;
			this.render();
		});

		const extSel = controls.createEl("select", { cls: "dropdown sc-select" });
		const allOpt = extSel.createEl("option", { value: "all", text: this.tr("filterAllTypes") });
		if (this.storageExtFilter === "all") allOpt.selected = true;
		for (const ext of exts) {
			const opt = extSel.createEl("option", { value: ext, text: ext === "(none)" ? ext : `.${ext}` });
			if (ext === this.storageExtFilter) opt.selected = true;
		}
		extSel.addEventListener("change", () => {
			this.storageExtFilter = extSel.value;
			this.render();
		});

		const limSel = controls.createEl("select", { cls: "dropdown sc-select" });
		for (const lim of [25, 50, 100]) {
			const opt = limSel.createEl("option", {
				value: String(lim),
				text: this.tr("showLimit", { n: lim }),
			});
			if (lim === this.storageLimit) opt.selected = true;
		}
		limSel.addEventListener("change", () => {
			this.storageLimit = Number(limSel.value);
			this.render();
		});

		for (const f of shown) {
			const row = largeSec.createDiv({ cls: "sc-row" });
			const info = row.createDiv({ cls: "sc-row-info" });
			info.createDiv({ text: f.name, cls: "sc-row-title" });
			info.createDiv({ text: `${f.path} · ${formatBytes(f.size)}`, cls: "sc-row-sub" });
			const btns = row.createDiv({ cls: "sc-row-actions" });
			const openBtn = btns.createEl("button", { text: this.tr("openFile"), cls: "sc-btn" });
			openBtn.addEventListener("click", () => this.openVaultFile(f.path));
			const trashBtn = btns.createEl("button", { text: this.tr("trashFile"), cls: "sc-btn" });
			trashBtn.addEventListener("click", async () => {
				if (await safeTrashFile(this.app, f.path)) {
					new Notice(this.tr("trashedNotice", { name: f.name }));
					await this.refreshData(true);
					this.render();
				}
			});
		}
	}

	private async handleSingleCompress(path: string): Promise<void> {
		const f = this.app.vault.getAbstractFileByPath(path);
		if (!(f instanceof TFile)) return;
		const res = await compressVaultImageToWebP(this.app, f, this.plugin.settings);
		if (res) {
			new Notice(
				this.tr("compressedNotice", {
					saved: formatBytes(res.savedBytes),
					pct: res.savedPercent,
				})
			);
			await this.refreshData(true);
			this.render();
		}
	}

	private createKpiCard(
		parent: HTMLElement,
		label: string,
		value: string,
		sub: string,
		state: "ok" | "warn" | "danger"
	): void {
		const card = parent.createDiv({ cls: `sc-kpi sc-kpi-${state}` });
		card.createDiv({ text: label, cls: "sc-kpi-label" });
		card.createDiv({ text: value, cls: "sc-kpi-value" });
		card.createDiv({ text: sub, cls: "sc-kpi-sub" });
	}

	private createSection(
		parent: HTMLElement,
		title: string,
		count: number,
		state: "ok" | "warn" | "danger"
	): HTMLElement {
		const sec = parent.createDiv({ cls: `sc-section sc-section-${state}` });
		const head = sec.createDiv({ cls: "sc-section-head" });
		head.createEl("h3", { text: `${title} (${count})` });
		return sec;
	}
}

class ProUpgradeModal extends Modal {
	private plugin: SyncCockpitPlugin;
	private fleet: DeviceRadarEntry[];

	constructor(app: App, plugin: SyncCockpitPlugin, fleet: DeviceRadarEntry[]) {
		super(app);
		this.plugin = plugin;
		this.fleet = fleet;
	}

	private tr(key: TranslationKey, vars?: Record<string, string | number>): string {
		return t(this.plugin.settings.language, key, vars);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("sc-pro-modal");

		contentEl.createEl("h2", { text: this.tr("proModalTitle") });

		const report = this.plugin.lastReport;
		const items: string[] = [];
		if (report) {
			if (report.compressibleImages.length > 0) {
				const est = estimateWebpSavingsBytes(report.compressibleImages);
				items.push(
					this.tr("proModalItemImages", {
						n: report.compressibleImages.length,
						est: formatBytes(est),
					})
				);
			}
			if (report.orphanAttachments.length > 0) {
				items.push(
					this.tr("proModalItemOrphans", {
						n: report.orphanAttachments.length,
						size: formatBytes(report.totalOrphanBytes),
					})
				);
			}
			if (report.filenameIssues.length > 0) {
				items.push(this.tr("proModalItemFilenames", { n: report.filenameIssues.length }));
			}
		}
		if (this.fleet.length > 2) {
			items.push(this.tr("proModalItemFleet", { n: this.fleet.length }));
		}

		if (items.length > 0) {
			contentEl.createDiv({ text: this.tr("proModalVaultSummary"), cls: "sc-diff-title" });
			const ul = contentEl.createEl("ul", { cls: "sc-pro-modal-list" });
			for (const line of items) {
				ul.createEl("li", { text: line });
			}
		}

		contentEl.createDiv({ text: this.tr("proModalRoi"), cls: "sc-pro-modal-roi" });

		const footer = contentEl.createDiv({ cls: "sc-pro-modal-actions" });
		if (this.plugin.settings.checkoutUrl) {
			const buyBtn = footer.createEl("button", {
				text: this.tr("proModalBuyBtn"),
				cls: "mod-cta",
			});
			buyBtn.addEventListener("click", () => {
				window.open(this.plugin.settings.checkoutUrl, "_blank");
				this.close();
			});
		}

		const keyBtn = footer.createEl("button", { text: this.tr("proModalEnterKeyBtn") });
		keyBtn.addEventListener("click", () => {
			this.close();
			const settingMgr = (
				this.app as unknown as {
					setting?: { open: () => void; openTabById: (id: string) => void };
				}
			).setting;
			if (settingMgr) {
				settingMgr.open();
				settingMgr.openTabById(this.plugin.manifest.id);
			}
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

