import { Notice, Plugin, TFile } from "obsidian";
import { COMPRESSIBLE_IMAGE_EXTS, formatBytes, isPathExcluded } from "./src/core";
import { compressVaultImageToWebP } from "./src/compressor";
import { t } from "./src/i18n";
import {
	canUseFeature,
	DEFAULT_POLAR_CHECKOUT_URL,
	DEFAULT_POLAR_ORGANIZATION_ID,
	maybeRevalidatePolarLicense,
} from "./src/license";
import { runPreflightScan } from "./src/preflight";
import { ensureDeviceIdentity, readDeviceFleet, writeDeviceHeartbeat } from "./src/radar";
import { createConfigSnapshot, maybeAutoSnapshot } from "./src/snapshots";
import { SyncCockpitSettingTab } from "./src/settings";
import { DEFAULT_SETTINGS, type PreflightReport, type SyncCockpitSettings } from "./src/types";
import { SyncCockpitView, VIEW_TYPE_SYNC_COCKPIT } from "./src/view";

export default class SyncCockpitPlugin extends Plugin {
	settings: SyncCockpitSettings = DEFAULT_SETTINGS;
	lastReport: PreflightReport | null = null;
	private statusBarEl: HTMLElement | null = null;
	private compressingPaths = new Set<string>();

	async onload(): Promise<void> {
		await this.loadSettings();

		if (ensureDeviceIdentity(this.settings)) {
			await this.saveSettings();
		}

		this.registerView(
			VIEW_TYPE_SYNC_COCKPIT,
			(leaf) => new SyncCockpitView(leaf, this)
		);

		this.addRibbonIcon("gauge", t(this.settings.language, "openCockpit"), () => {
			void this.activateView();
		});

		this.addCommand({
			id: "open-dashboard",
			name: t(this.settings.language, "openCockpit"),
			callback: () => void this.activateView(),
		});

		this.addCommand({
			id: "run-sync-preflight",
			name: t(this.settings.language, "runPreflight"),
			callback: () => {
				this.runScan();
				void this.activateView();
			},
		});

		this.addCommand({
			id: "take-config-snapshot",
			name: t(this.settings.language, "takeSnapshot"),
			callback: async () => {
				const snap = await createConfigSnapshot(this.app, this.settings, "manual");
				new Notice(t(this.settings.language, "snapshotCreated", { n: snap.files.length }));
				this.refreshUI();
			},
		});

		this.addCommand({
			id: "send-device-heartbeat",
			name: t(this.settings.language, "sendHeartbeat"),
			callback: async () => {
				await writeDeviceHeartbeat(this.app, this.settings, this.manifest.version);
				this.refreshUI();
			},
		});

		this.addSettingTab(new SyncCockpitSettingTab(this.app, this));

		this.statusBarEl = this.addStatusBarItem();
		this.statusBarEl.addClass("sc-status-bar");
		this.statusBarEl.addEventListener("click", () => void this.activateView());

		// Run initial checks once workspace & metadataCache are ready
		this.app.workspace.onLayoutReady(() => {
			void (async () => {
				if (await maybeRevalidatePolarLicense(this.settings)) {
					await this.saveSettings();
				}

				this.runScan();

				if (this.settings.radarEnabled) {
					await writeDeviceHeartbeat(this.app, this.settings, this.manifest.version);
					await this.checkSilentDevicesNotice();
				}

				if (
					this.settings.autoSnapshotOnStartup &&
					canUseFeature(this.settings, "auto-snapshots")
				) {
					await maybeAutoSnapshot(this.app, this.settings);
				}
			})();
		});

		// Periodic device heartbeat + lightweight preflight refresh
		const intervalMs = Math.max(1, this.settings.heartbeatIntervalMin) * 60 * 1000;
		this.registerInterval(
			window.setInterval(() => {
				void (async () => {
					this.runScan();
					if (this.settings.radarEnabled) {
						await writeDeviceHeartbeat(this.app, this.settings, this.manifest.version);
					}
				})();
			}, intervalMs)
		);

		// Pro: Auto-compress newly created large PNG/JPEG attachments
		this.registerEvent(
			this.app.vault.on("create", (file) => {
				if (!(file instanceof TFile)) return;
				if (!this.settings.autoCompressOnCreate) return;
				if (!canUseFeature(this.settings, "auto-webp")) return;
				if (isPathExcluded(file.path, this.settings.excludedFolders)) return;
				if (!COMPRESSIBLE_IMAGE_EXTS.has(file.extension.toLowerCase())) return;
				if (file.stat.size < this.settings.webpMinSizeKB * 1024) return;
				if (this.compressingPaths.has(file.path)) return;

				this.compressingPaths.add(file.path);
				window.setTimeout(() => {
					void (async () => {
						try {
							const live = this.app.vault.getAbstractFileByPath(file.path);
							if (live instanceof TFile) {
								const res = await compressVaultImageToWebP(this.app, live, this.settings);
								if (res) {
									new Notice(
										t(this.settings.language, "compressedNotice", {
											saved: formatBytes(res.savedBytes),
											pct: res.savedPercent,
										})
									);
									this.runScan();
								}
							}
						} finally {
							this.compressingPaths.delete(file.path);
						}
					})();
				}, 1500);
			})
		);
	}

	onunload(): void {
		// Obsidian preserves view leaf positions across plugin reloads automatically.
	}

	async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as Partial<SyncCockpitSettings> | null;
		this.settings = {
			...DEFAULT_SETTINGS,
			...(raw || {}),
			checkoutUrl: DEFAULT_POLAR_CHECKOUT_URL,
			polarOrganizationId: DEFAULT_POLAR_ORGANIZATION_ID,
			license: {
				...DEFAULT_SETTINGS.license,
				...(raw?.license || {}),
			},
		};
	}

	async saveSettings(): Promise<void> {
		// Keep per-device identity in localStorage only so synced data.json never
		// overwrites another device's name or ID.
		const toPersist = { ...this.settings, deviceId: "", deviceName: "" };
		await this.saveData(toPersist);
	}

	runScan(): PreflightReport {
		this.lastReport = runPreflightScan(this.app, this.settings);
		this.updateStatusBar();
		this.refreshUI();
		return this.lastReport;
	}

	updateStatusBar(): void {
		if (!this.statusBarEl) return;
		this.statusBarEl.empty();

		if (!this.settings.showStatusBar || !this.lastReport) {
			this.statusBarEl.addClass("is-hidden");
			return;
		}
		this.statusBarEl.removeClass("is-hidden");
		this.statusBarEl.removeClass("sc-sb-ok", "sc-sb-warn", "sc-sb-danger", "sc-sb-dark");

		const report = this.lastReport;
		const hazards =
			report.oversizedFiles.length +
			report.filenameIssues.length +
			report.conflictFiles.length;

		if (hazards > 0 || report.usagePercent >= this.settings.storageDangerPercent) {
			this.statusBarEl.addClass("sc-sb-danger");
			this.statusBarEl.setText(
				`${t(this.settings.language, "statusAlert")}: ${hazards} · ${report.usagePercent}%`
			);
		} else if (report.usagePercent >= this.settings.storageWarnPercent) {
			this.statusBarEl.addClass("sc-sb-warn");
			this.statusBarEl.setText(
				`${t(this.settings.language, "statusWarn")}: ${report.usagePercent}%`
			);
		} else {
			this.statusBarEl.addClass("sc-sb-ok");
			if (this.settings.darkCockpitStatusBar) {
				this.statusBarEl.addClass("sc-sb-dark");
			}
			this.statusBarEl.setText(
				`${t(this.settings.language, "statusOk")} · ${formatBytes(report.totalBytes)}`
			);
		}
	}

	refreshUI(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SYNC_COCKPIT)) {
			const view = leaf.view;
			if (view instanceof SyncCockpitView) {
				view.render();
			}
		}
	}

	async activateView(): Promise<void> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(VIEW_TYPE_SYNC_COCKPIT)[0];
		if (!leaf) {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({ type: VIEW_TYPE_SYNC_COCKPIT, active: true });
		}
		await workspace.revealLeaf(leaf);
	}

	private async checkSilentDevicesNotice(): Promise<void> {
		if (!this.settings.notifySilentDevices) return;
		if (!canUseFeature(this.settings, "radar-alerts")) return;

		const fleet = await readDeviceFleet(this.app, this.settings);
		const offline = fleet.filter((d) => !d.isCurrentDevice && d.health === "offline");
		if (offline.length > 0) {
			const names = offline.map((d) => d.deviceName).join(", ");
			new Notice(`Sync Cockpit: ${t(this.settings.language, "deviceOffline")} — ${names}`, 8000);
		}
	}
}
