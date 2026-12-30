import { moment } from "obsidian";
import type { LanguagePreference } from "./types";

export type Locale = "en" | "fr";

const STRINGS = {
	en: {
		pluginName: "Sync Cockpit",
		openCockpit: "Open Sync Cockpit",
		runPreflight: "Run sync preflight scan",
		takeSnapshot: "Take config snapshot now",
		sendHeartbeat: "Send device heartbeat now",
		// Tabs
		tabPreflight: "Preflight",
		tabRadar: "Fleet radar",
		tabSnapshots: "Settings safe",
		tabStorage: "Storage",
		// Status bar
		statusOk: "Sync OK",
		statusWarn: "Sync warn",
		statusAlert: "Sync alert",
		// Header / General
		rescan: "Rescan",
		scanning: "Scanning vault…",
		lastScan: "Last scan",
		proBadge: "PRO",
		freeBadge: "FREE",
		unlockPro: "Unlock Pro",
		proRequiredNotice: "This batch/automation action requires Sync Cockpit Pro. Activate your license in plugin settings.",
		// Preflight summary cards
		cardBudget: "Storage budget",
		cardOversized: "Oversized files",
		cardFilenames: "Invalid filenames",
		cardConflicts: "Conflict copies",
		cardOrphans: "Orphan attachments",
		allClearTitle: "Dark Cockpit — All systems nominal",
		allClearDesc: "No oversized files, no cross-OS filename hazards, and no conflict copies detected.",
		// Preflight sections
		secOversized: "Files exceeding single-file sync limit",
		secFilenames: "Cross-OS filename hazards (Windows / macOS / iOS)",
		secConflicts: "Sync conflict copies",
		secOrphans: "Unused attachments (orphans)",
		secLargest: "Largest files in vault",
		// Actions
		openFile: "Open",
		fixRename: "Safe rename",
		batchRenamePro: "Fix all filenames (Pro)",
		compressWebp: "Convert to WebP",
		batchWebpPro: "Optimize all large images to WebP (Pro)",
		trashFile: "Move to trash",
		batchTrashOrphansPro: "Trash all orphans (Pro)",
		// Reasons
		"forbidden-chars": "Forbidden characters (: ? * < > | \" \\)",
		"trailing-space-or-dot": "Trailing space or dot (blocked on Windows)",
		"leading-space": "Leading space",
		"windows-reserved": "Windows reserved filename (CON, PRN, AUX, NUL…)",
		"invalid-parent-folder": "Parent folder has invalid characters",
		"path-too-long": "Path longer than 240 characters",
		// Radar
		radarTitle: "Connected device fleet",
		radarDesc: "Each device writes its own lightweight heartbeat file (_sync-cockpit/devices/) so you can spot silent phones, desktops, or obsidian-headless servers without conflicts.",
		radarEmpty: "No device heartbeats found yet. Click 'Pulse now' to register this device.",
		pulseNow: "Pulse now",
		copyHeadlessScript: "Copy headless script",
		headlessScriptCopied: "Headless heartbeat snippet copied to clipboard!",
		deviceActive: "Active",
		deviceQuiet: "Quiet",
		deviceOffline: "Silent / offline",
		currentDeviceTag: "This device",
		seenAgoMin: "{n} min ago",
		seenAgoHours: "{n} h ago",
		seenAgoDays: "{n} d ago",
		seenJustNow: "just now",
		radarFreeLimit: "Free plan displays up to 2 devices ({hidden} more hidden). Upgrade to Pro for unlimited fleet monitoring & alerts.",
		// Snapshots
		snapshotsTitle: "Configuration snapshots (Settings safe)",
		snapshotsDesc: "Protects your vault configuration (enabled plugins, hotkeys, appearance, app settings) against accidental reverse-sync overwrites. Plugin secrets (data.json) are never copied.",
		takeSnapshotBtn: "Take snapshot",
		noSnapshots: "No configuration snapshots yet.",
		compareNow: "Compare with live",
		restoreAll: "Restore",
		restoreSelectivePro: "Restore file (Pro)",
		snapshotCreated: "Config snapshot saved ({n} files).",
		snapshotRestored: "Configuration restored from snapshot. Reload Obsidian to apply plugin changes.",
		diffTitle: "Diff vs current vault config",
		diffUnchanged: "Identical to current settings",
		// Storage tab
		storageSummary: "{used} used of {limit} ({pct}%)",
		storageHintStandard: "Stay under 1 GB & 5 MB/file to keep Obsidian Sync Standard ($4/mo) instead of upgrading to Plus.",
		compressibleTitle: "Large PNG/JPEG images ready for WebP optimization",
		noCompressible: "No PNG/JPEG images larger than {kb} KB found.",
		// Notices
		renamedNotice: "Safely renamed to {name} (links updated).",
		batchRenamedNotice: "Safely renamed {n} file(s).",
		compressedNotice: "Converted to WebP: saved {saved} ({pct}%).",
		batchCompressedNotice: "Optimized {n} image(s), saved {saved} total.",
		trashedNotice: "Moved {name} to system/vault trash.",
		batchTrashedNotice: "Moved {n} orphan attachment(s) to trash ({saved} freed).",
		// Settings
		setGeneralHeading: "General & sync plan",
		setLanguage: "Interface language",
		setLanguageDesc: "Auto follows Obsidian's language setting.",
		setPlan: "Sync plan preset",
		setPlanDesc: "Sets vault storage and single-file size limits for preflight checks.",
		setCustomVault: "Custom vault limit (MB)",
		setCustomFile: "Custom max file size (MB)",
		setExcluded: "Excluded folders",
		setExcludedDesc: "Comma-separated folder paths ignored during scans.",
		setStatusBar: "Show status bar gauge",
		setStatusBarDesc: "Displays a compact sync health indicator in the bottom status bar.",
		setDarkCockpit: "Dark Cockpit mode",
		setDarkCockpitDesc: "Keep the status bar muted when everything is healthy; highlight only on warnings or hazards.",
		setCompressorHeading: "Image optimizer (WebP)",
		setWebpQuality: "WebP quality",
		setWebpQualityDesc: "Higher = sharper image, larger file (0.82 recommended).",
		setWebpMaxWidth: "Max image width (px)",
		setWebpMaxWidthDesc: "Images wider than this are downscaled proportionally.",
		setWebpMinSize: "Minimum image size to flag (KB)",
		setAutoCompress: "Auto-compress new large images (Pro)",
		setAutoCompressDesc: "Automatically convert newly pasted PNG/JPEG files over the threshold into WebP.",
		setRadarHeading: "Device fleet radar",
		setRadarEnabled: "Enable device heartbeat",
		setRadarEnabledDesc: "Periodically write this device's heartbeat file inside _sync-cockpit/devices/.",
		setDeviceName: "Device display name",
		setDeviceNameDesc: "Friendly name shown on the fleet radar (e.g., Work Laptop, Pixel 9, Hetzner).",
		setQuietHours: "Quiet warning threshold (hours)",
		setOfflineHours: "Offline alert threshold (hours)",
		setNotifySilent: "Notify on silent devices (Pro)",
		setNotifySilentDesc: "Show a notice on startup if another device has stopped syncing past the offline threshold.",
		setSnapshotsHeading: "Settings safe (config snapshots)",
		setAutoSnapshot: "Auto-snapshot config on startup (Pro)",
		setAutoSnapshotDesc: "Automatically save a snapshot when your vault configuration changes.",
		setLicenseHeading: "Sync Cockpit Pro license",
		setLicenseDesc: "Diagnostic checks, individual fixes, 2-device radar, and manual snapshots are free forever. Pro unlocks batch fixes, auto-WebP compression, unlimited fleet radar, and automatic config snapshots.",
		setLicenseKey: "Lemon Squeezy license key",
		setLicenseKeyPlaceholder: "Enter your license key…",
		setLicenseActivate: "Activate",
		setLicenseDeactivate: "Remove key",
		setLicenseBuy: "Get Pro license",
		licenseActiveMsg: "Pro license active ({email}).",
		licenseFreeMsg: "Free edition active.",
		licenseInvalidMsg: "License key could not be verified. Check the key and your internet connection.",
	},
	fr: {
		pluginName: "Sync Cockpit",
		openCockpit: "Ouvrir Sync Cockpit",
		runPreflight: "Lancer l'audit pré-vol de synchro",
		takeSnapshot: "Prendre un instantané de la config",
		sendHeartbeat: "Envoyer le battement de cet appareil",
		// Tabs
		tabPreflight: "Pré-vol",
		tabRadar: "Radar flotte",
		tabSnapshots: "Coffre réglages",
		tabStorage: "Stockage",
		// Status bar
		statusOk: "Sync OK",
		statusWarn: "Sync vigilance",
		statusAlert: "Sync alerte",
		// Header / General
		rescan: "Réanalyser",
		scanning: "Analyse du coffre…",
		lastScan: "Dernière analyse",
		proBadge: "PRO",
		freeBadge: "GRATUIT",
		unlockPro: "Passer en Pro",
		proRequiredNotice: "Cette action en lot / automatisation nécessite Sync Cockpit Pro. Active ta licence dans les réglages du plugin.",
		// Preflight summary cards
		cardBudget: "Budget stockage",
		cardOversized: "Fichiers trop lourds",
		cardFilenames: "Noms incompatibles",
		cardConflicts: "Copies de conflit",
		cardOrphans: "Pièces orphelines",
		allClearTitle: "Dark Cockpit — Tous les voyants au vert",
		allClearDesc: "Aucun fichier hors limite, aucun nom incompatible multi-OS et aucun conflit détecté.",
		// Preflight sections
		secOversized: "Fichiers dépassant la limite par fichier",
		secFilenames: "Noms incompatibles multi-OS (Windows / macOS / iOS)",
		secConflicts: "Fichiers de conflit de synchro",
		secOrphans: "Pièces jointes inutilisées (orphelines)",
		secLargest: "Plus gros fichiers du coffre",
		// Actions
		openFile: "Ouvrir",
		fixRename: "Renommer proprement",
		batchRenamePro: "Tout renommer proprement (Pro)",
		compressWebp: "Convertir en WebP",
		batchWebpPro: "Optimiser toutes les grosses images en WebP (Pro)",
		trashFile: "Corbeille",
		batchTrashOrphansPro: "Mettre tous les orphelins à la corbeille (Pro)",
		// Reasons
		"forbidden-chars": "Caractères interdits (: ? * < > | \" \\)",
		"trailing-space-or-dot": "Espace ou point final (bloqué sous Windows)",
		"leading-space": "Espace en début de nom",
		"windows-reserved": "Nom réservé Windows (CON, PRN, AUX, NUL…)",
		"invalid-parent-folder": "Dossier parent avec caractères invalides",
		"path-too-long": "Chemin supérieur à 240 caractères",
		// Radar
		radarTitle: "Radar de flotte multi-appareils",
		radarDesc: "Chaque appareil écrit son propre fichier léger (_sync-cockpit/devices/) pour repérer un téléphone, PC ou serveur obsidian-headless devenu silencieux, sans conflit.",
		radarEmpty: "Aucun battement détecté pour l'instant. Clique sur « Émettre maintenant » pour enregistrer cet appareil.",
		pulseNow: "Émettre maintenant",
		copyHeadlessScript: "Copier script serveur headless",
		headlessScriptCopied: "Commande de battement pour serveur headless copiée !",
		deviceActive: "Actif",
		deviceQuiet: "Silencieux",
		deviceOffline: "Hors ligne / muet",
		currentDeviceTag: "Cet appareil",
		seenAgoMin: "il y a {n} min",
		seenAgoHours: "il y a {n} h",
		seenAgoDays: "il y a {n} j",
		seenJustNow: "à l'instant",
		radarFreeLimit: "La version gratuite affiche jusqu'à 2 appareils ({hidden} masqué(s)). Passe en Pro pour surveiller toute ta flotte + alertes.",
		// Snapshots
		snapshotsTitle: "Instantanés de configuration (Coffre réglages)",
		snapshotsDesc: "Protège les réglages du coffre (plugins actifs, raccourcis, apparence, options) contre un écrasement lors d'une synchro inversée. Les secrets (data.json) ne sont jamais copiés.",
		takeSnapshotBtn: "Prendre un instantané",
		noSnapshots: "Aucun instantané de configuration pour l'instant.",
		compareNow: "Comparer",
		restoreAll: "Restaurer",
		restoreSelectivePro: "Restaurer ce fichier (Pro)",
		snapshotCreated: "Instantané enregistré ({n} fichiers).",
		snapshotRestored: "Configuration restaurée. Recharge Obsidian pour appliquer les changements de plugins.",
		diffTitle: "Différences avec la configuration actuelle",
		diffUnchanged: "Identique aux réglages actuels",
		// Storage tab
		storageSummary: "{used} utilisés sur {limit} ({pct} %)",
		storageHintStandard: "Reste sous 1 Go et 5 Mo/fichier pour conserver Obsidian Sync Standard (4 $/mois) sans passer au forfait Plus.",
		compressibleTitle: "Grosses images PNG/JPEG optimisables en WebP",
		noCompressible: "Aucune image PNG/JPEG de plus de {kb} Ko détectée.",
		// Notices
		renamedNotice: "Renommé proprement en {name} (liens mis à jour).",
		batchRenamedNotice: "{n} fichier(s) renommé(s) proprement.",
		compressedNotice: "Converti en WebP : {saved} économisés ({pct} %).",
		batchCompressedNotice: "{n} image(s) optimisée(s), {saved} économisés au total.",
		trashedNotice: "{name} déplacé vers la corbeille.",
		batchTrashedNotice: "{n} pièce(s) orpheline(s) déplacée(s) vers la corbeille ({saved} libérés).",
		// Settings
		setGeneralHeading: "Général & forfait de synchro",
		setLanguage: "Langue de l'interface",
		setLanguageDesc: "Auto suit la langue d'Obsidian.",
		setPlan: "Profil de forfait Sync",
		setPlanDesc: "Définit les seuils de stockage total et de taille maximale par fichier.",
		setCustomVault: "Plafond personnalisé du coffre (Mo)",
		setCustomFile: "Taille maximale par fichier (Mo)",
		setExcluded: "Dossiers exclus",
		setExcludedDesc: "Chemins séparés par des virgules, ignorés lors des analyses.",
		setStatusBar: "Afficher la jauge en barre d'état",
		setStatusBarDesc: "Affiche un indicateur compact de santé de synchro en bas de fenêtre.",
		setDarkCockpit: "Mode Dark Cockpit",
		setDarkCockpitDesc: "Garde la barre d'état discrète quand tout va bien ; alerte visuelle uniquement en cas d'anomalie.",
		setCompressorHeading: "Optimiseur d'images (WebP)",
		setWebpQuality: "Qualité WebP",
		setWebpQualityDesc: "Plus élevé = plus net mais plus lourd (0.82 recommandé).",
		setWebpMaxWidth: "Largeur maximale (px)",
		setWebpMaxWidthDesc: "Les images plus larges sont redimensionnées proportionnellement.",
		setWebpMinSize: "Taille minimale à signaler (Ko)",
		setAutoCompress: "Compression auto des nouvelles grosses images (Pro)",
		setAutoCompressDesc: "Convertit automatiquement en WebP les nouvelles images PNG/JPEG collées au-dessus du seuil.",
		setRadarHeading: "Radar de flotte multi-appareils",
		setRadarEnabled: "Activer le battement de cet appareil",
		setRadarEnabledDesc: "Écrit périodiquement l'état de cet appareil dans _sync-cockpit/devices/.",
		setDeviceName: "Nom affiché de cet appareil",
		setDeviceNameDesc: "Nom lisible sur le radar (ex. PC Bureau, Téléphone, Hetzner).",
		setQuietHours: "Seuil d'avertissement silencieux (heures)",
		setOfflineHours: "Seuil d'alerte hors ligne (heures)",
		setNotifySilent: "Notifier si un appareil devient muet (Pro)",
		setNotifySilentDesc: "Affiche une alerte au démarrage si un autre appareil ne synchronise plus depuis le seuil hors ligne.",
		setSnapshotsHeading: "Coffre réglages (instantanés .obsidian)",
		setAutoSnapshot: "Instantané automatique au démarrage (Pro)",
		setAutoSnapshotDesc: "Enregistre automatiquement un instantané quand la configuration du coffre a changé.",
		setLicenseHeading: "Licence Sync Cockpit Pro",
		setLicenseDesc: "Le diagnostic complet, les corrections fichier par fichier, le radar (2 appareils) et les instantanés manuels sont gratuits. Pro débloque les actions en lot, la compression WebP auto, le radar illimité et les instantanés automatiques.",
		setLicenseKey: "Clé de licence Lemon Squeezy",
		setLicenseKeyPlaceholder: "Saisis ta clé de licence…",
		setLicenseActivate: "Activer",
		setLicenseDeactivate: "Retirer la clé",
		setLicenseBuy: "Obtenir une licence Pro",
		licenseActiveMsg: "Licence Pro active ({email}).",
		licenseFreeMsg: "Édition gratuite active.",
		licenseInvalidMsg: "Impossible de valider cette clé. Vérifie la clé et ta connexion internet.",
	},
} as const;

export type TranslationKey = keyof typeof STRINGS.en;

export function resolveLocale(pref: LanguagePreference): Locale {
	if (pref === "fr" || pref === "en") return pref;
	try {
		const loc = (moment.locale() || "").toLowerCase();
		if (loc.startsWith("fr")) return "fr";
	} catch {
		// Fallback to navigator
	}
	if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("fr")) {
		return "fr";
	}
	return "en";
}

export function t(
	pref: LanguagePreference,
	key: TranslationKey,
	vars?: Record<string, string | number>
): string {
	const locale = resolveLocale(pref);
	let text: string = STRINGS[locale][key] ?? STRINGS.en[key] ?? key;
	if (vars) {
		for (const [k, v] of Object.entries(vars)) {
			text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
		}
	}
	return text;
}
