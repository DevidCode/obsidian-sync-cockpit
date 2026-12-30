import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import { t, type TranslationKey } from "./i18n";
import {
	activatePolarLicense,
	clearLocalActivation,
	DEFAULT_POLAR_CHECKOUT_URL,
	DEFAULT_POLAR_ORGANIZATION_ID,
	isProActive,
} from "./license";
import { getLocalDeviceName, setLocalDeviceName } from "./radar";
import type { LanguagePreference, SyncPlanPreset } from "./types";
import type SyncCockpitPlugin from "../main";

export class SyncCockpitSettingTab extends PluginSettingTab {
	plugin: SyncCockpitPlugin;

	constructor(app: App, plugin: SyncCockpitPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	private tr(key: TranslationKey, vars?: Record<string, string | number>): string {
		return t(this.plugin.settings.language, key, vars);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		const { settings } = this.plugin;
		const pro = isProActive(settings);

		// --- General & Sync plan ---
		new Setting(containerEl).setName(this.tr("setGeneralHeading")).setHeading();

		new Setting(containerEl)
			.setName(this.tr("setLanguage"))
			.setDesc(this.tr("setLanguageDesc"))
			.addDropdown((dd) =>
				dd
					.addOption("auto", "Auto")
					.addOption("en", "English")
					.addOption("fr", "Français")
					.setValue(settings.language)
					.onChange(async (val) => {
						settings.language = val as LanguagePreference;
						await this.plugin.saveSettings();
						this.plugin.refreshUI();
						this.display();
					})
			);

		new Setting(containerEl)
			.setName(this.tr("setPlan"))
			.setDesc(this.tr("setPlanDesc"))
			.addDropdown((dd) =>
				dd
					.addOption("standard", "Obsidian Sync Standard (1 GB / 5 MB)")
					.addOption("plus", "Obsidian Sync Plus (10 GB / 200 MB)")
					.addOption("custom", "Custom")
					.setValue(settings.planPreset)
					.onChange(async (val) => {
						settings.planPreset = val as SyncPlanPreset;
						await this.plugin.saveSettings();
						this.plugin.runScan();
						this.display();
					})
			);

		if (settings.planPreset === "custom") {
			new Setting(containerEl)
				.setName(this.tr("setCustomVault"))
				.addText((txt) =>
					txt.setValue(String(settings.customMaxVaultMB)).onChange(async (val) => {
						const n = Number(val);
						if (!Number.isNaN(n) && n >= 10) {
							settings.customMaxVaultMB = n;
							await this.plugin.saveSettings();
							this.plugin.runScan();
						}
					})
				);

			new Setting(containerEl)
				.setName(this.tr("setCustomFile"))
				.addText((txt) =>
					txt.setValue(String(settings.customMaxFileMB)).onChange(async (val) => {
						const n = Number(val);
						if (!Number.isNaN(n) && n >= 1) {
							settings.customMaxFileMB = n;
							await this.plugin.saveSettings();
							this.plugin.runScan();
						}
					})
				);
		}

		new Setting(containerEl)
			.setName(this.tr("setExcluded"))
			.setDesc(this.tr("setExcludedDesc"))
			.addText((txt) =>
				txt.setValue(settings.excludedFolders.join(", ")).onChange(async (val) => {
					settings.excludedFolders = val
						.split(",")
						.map((s) => s.trim())
						.filter(Boolean);
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setStatusBar"))
			.setDesc(this.tr("setStatusBarDesc"))
			.addToggle((tog) =>
				tog.setValue(settings.showStatusBar).onChange(async (val) => {
					settings.showStatusBar = val;
					await this.plugin.saveSettings();
					this.plugin.updateStatusBar();
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setDarkCockpit"))
			.setDesc(this.tr("setDarkCockpitDesc"))
			.addToggle((tog) =>
				tog.setValue(settings.darkCockpitStatusBar).onChange(async (val) => {
					settings.darkCockpitStatusBar = val;
					await this.plugin.saveSettings();
					this.plugin.updateStatusBar();
				})
			);

		// --- WebP Image Optimizer ---
		new Setting(containerEl).setName(this.tr("setCompressorHeading")).setHeading();

		new Setting(containerEl)
			.setName(this.tr("setWebpQuality"))
			.setDesc(this.tr("setWebpQualityDesc"))
			.addSlider((sl) =>
				sl
					.setLimits(0.5, 0.95, 0.01)
					.setValue(settings.webpQuality)
					.setDynamicTooltip()
					.onChange(async (val) => {
						settings.webpQuality = val;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName(this.tr("setWebpMaxWidth"))
			.setDesc(this.tr("setWebpMaxWidthDesc"))
			.addText((txt) =>
				txt.setValue(String(settings.webpMaxWidth)).onChange(async (val) => {
					const n = Number(val);
					if (!Number.isNaN(n) && n >= 0) {
						settings.webpMaxWidth = n;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setWebpMinSize"))
			.addText((txt) =>
				txt.setValue(String(settings.webpMinSizeKB)).onChange(async (val) => {
					const n = Number(val);
					if (!Number.isNaN(n) && n >= 50) {
						settings.webpMinSizeKB = n;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setAutoCompress"))
			.setDesc(this.tr("setAutoCompressDesc"))
			.addToggle((tog) =>
				tog.setValue(settings.autoCompressOnCreate).onChange(async (val) => {
					if (val && !pro) {
						new Notice(this.tr("proRequiredNotice"), 5000);
						tog.setValue(false);
						return;
					}
					settings.autoCompressOnCreate = val;
					await this.plugin.saveSettings();
				})
			);

		// --- Device Fleet Radar ---
		new Setting(containerEl).setName(this.tr("setRadarHeading")).setHeading();

		new Setting(containerEl)
			.setName(this.tr("setRadarEnabled"))
			.setDesc(this.tr("setRadarEnabledDesc"))
			.addToggle((tog) =>
				tog.setValue(settings.radarEnabled).onChange(async (val) => {
					settings.radarEnabled = val;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setDeviceName"))
			.setDesc(this.tr("setDeviceNameDesc"))
			.addText((txt) =>
				txt.setValue(getLocalDeviceName()).onChange(async (val) => {
					const clean = val.trim() || "Obsidian";
					setLocalDeviceName(clean);
					settings.deviceName = clean;
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setQuietHours"))
			.addText((txt) =>
				txt.setValue(String(settings.quietThresholdHours)).onChange(async (val) => {
					const n = Number(val);
					if (!Number.isNaN(n) && n >= 1) {
						settings.quietThresholdHours = n;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setOfflineHours"))
			.addText((txt) =>
				txt.setValue(String(settings.offlineThresholdHours)).onChange(async (val) => {
					const n = Number(val);
					if (!Number.isNaN(n) && n >= 1) {
						settings.offlineThresholdHours = n;
						await this.plugin.saveSettings();
					}
				})
			);

		new Setting(containerEl)
			.setName(this.tr("setNotifySilent"))
			.setDesc(this.tr("setNotifySilentDesc"))
			.addToggle((tog) =>
				tog.setValue(settings.notifySilentDevices).onChange(async (val) => {
					if (val && !pro) {
						new Notice(this.tr("proRequiredNotice"), 5000);
						tog.setValue(false);
						return;
					}
					settings.notifySilentDevices = val;
					await this.plugin.saveSettings();
				})
			);

		// --- Settings Safe ---
		new Setting(containerEl).setName(this.tr("setSnapshotsHeading")).setHeading();

		new Setting(containerEl)
			.setName(this.tr("setAutoSnapshot"))
			.setDesc(this.tr("setAutoSnapshotDesc"))
			.addToggle((tog) =>
				tog.setValue(settings.autoSnapshotOnStartup).onChange(async (val) => {
					if (val && !pro) {
						new Notice(this.tr("proRequiredNotice"), 5000);
						tog.setValue(false);
						return;
					}
					settings.autoSnapshotOnStartup = val;
					await this.plugin.saveSettings();
				})
			);

		// --- License (Polar.sh) ---
		new Setting(containerEl).setName(this.tr("setLicenseHeading")).setHeading();
		containerEl.createDiv({ text: this.tr("setLicenseDesc"), cls: "setting-item-description sc-license-desc" });

		const statusMsg = pro
			? this.tr("licenseActiveMsg", { email: settings.license.customerEmail })
			: this.tr("licenseFreeMsg");

		let keyInput = settings.license.key;
		const licSetting = new Setting(containerEl)
			.setName(this.tr("setLicenseKey"))
			.setDesc(statusMsg)
			.addText((txt) =>
				txt
					.setPlaceholder(this.tr("setLicenseKeyPlaceholder"))
					.setValue(settings.license.key)
					.onChange((val) => {
						keyInput = val.trim();
					})
			)
			.addButton((btn) =>
				btn
					.setButtonText(this.tr("setLicenseActivate"))
					.setCta()
					.onClick(async () => {
						btn.setDisabled(true);
						const state = await activatePolarLicense(
							keyInput,
							getLocalDeviceName(),
							settings.polarOrganizationId || DEFAULT_POLAR_ORGANIZATION_ID
						);
						settings.license = state;
						await this.plugin.saveSettings();
						btn.setDisabled(false);

						if (state.status === "active") {
							new Notice(this.tr("licenseActiveMsg", { email: state.customerEmail }));
						} else {
							new Notice(this.tr("licenseInvalidMsg"), 6000);
						}
						this.plugin.refreshUI();
						this.display();
					})
			);

		if (pro) {
			licSetting.addButton((btn) =>
				btn.setButtonText(this.tr("setLicenseDeactivate")).onClick(async () => {
					clearLocalActivation();
					settings.license = {
						key: "",
						status: "free",
						customerEmail: "",
						validatedAt: "",
						instanceId: "",
						expiresAt: null,
					};
					await this.plugin.saveSettings();
					this.plugin.refreshUI();
					this.display();
				})
			);
		} else {
			licSetting.addButton((btn) =>
				btn.setButtonText(this.tr("setLicenseBuy")).onClick(() => {
					window.open(settings.checkoutUrl || DEFAULT_POLAR_CHECKOUT_URL, "_blank");
				})
			);
		}
	}
}
