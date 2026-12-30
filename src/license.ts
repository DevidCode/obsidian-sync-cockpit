import { requestUrl } from "obsidian";
import type { LicenseState, ProFeature, SyncCockpitSettings } from "./types";

const POLAR_ACTIVATE_URL =
	"https://api.polar.sh/v1/customer-portal/license-keys/activate";
const POLAR_VALIDATE_URL =
	"https://api.polar.sh/v1/customer-portal/license-keys/validate";

const LOCAL_ACTIVATION_ID_KEY = "sync-cockpit-polar-activation-id";
const REVALIDATE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const DEFAULT_POLAR_ORGANIZATION_ID = "b632da01-1a98-42d5-b72c-1e16d2e44813";
export const DEFAULT_POLAR_CHECKOUT_URL =
	"https://buy.polar.sh/polar_cl_8u0Aju2eaoNQmt1WdVF4txJhxfBkJN5qYrALY14tpyo";

function getLocalActivationId(): string {
	try {
		return window.localStorage.getItem(LOCAL_ACTIVATION_ID_KEY) || "";
	} catch {
		return "";
	}
}

function setLocalActivationId(id: string): void {
	try {
		if (id) {
			window.localStorage.setItem(LOCAL_ACTIVATION_ID_KEY, id);
		} else {
			window.localStorage.removeItem(LOCAL_ACTIVATION_ID_KEY);
		}
	} catch {
		// Ignore storage errors
	}
}

export function isProActive(settings: SyncCockpitSettings): boolean {
	if (settings.license.status !== "active" || !settings.license.key) {
		return false;
	}
	if (settings.license.expiresAt) {
		const exp = Date.parse(settings.license.expiresAt);
		if (!Number.isNaN(exp) && exp < Date.now()) {
			return false;
		}
	}
	return true;
}

export function canUseFeature(
	settings: SyncCockpitSettings,
	_feature: ProFeature
): boolean {
	return isProActive(settings);
}

interface PolarActivateResponse {
	id?: string;
	license_key?: {
		status?: string;
		display_key?: string;
		expires_at?: string | null;
	};
}

interface PolarValidateResponse {
	status?: string;
	display_key?: string;
	expires_at?: string | null;
	activation?: {
		id?: string;
	};
}

/**
 * Activates a Polar.sh license key for this device via the public Customer Portal API.
 * Never requires a secret bearer token. Only called when the user enters a key.
 */
export async function activatePolarLicense(
	licenseKey: string,
	deviceLabel: string,
	organizationId = DEFAULT_POLAR_ORGANIZATION_ID
): Promise<LicenseState> {
	const cleanKey = licenseKey.trim();
	if (!cleanKey) {
		setLocalActivationId("");
		return {
			key: "",
			status: "free",
			customerEmail: "",
			validatedAt: "",
			instanceId: "",
			expiresAt: null,
		};
	}

	try {
		const resp = await requestUrl({
			url: POLAR_ACTIVATE_URL,
			method: "POST",
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				key: cleanKey,
				organization_id: organizationId,
				label: deviceLabel || "Obsidian",
			}),
			throw: false,
		});

		if (resp.status >= 200 && resp.status < 300) {
			const data = resp.json as PolarActivateResponse | null;
			const lk = data?.license_key;
			if (lk?.status === "granted") {
				const actId = data?.id || "";
				setLocalActivationId(actId);
				return {
					key: cleanKey,
					status: "active",
					customerEmail: lk.display_key || "Pro license",
					validatedAt: new Date().toISOString(),
					instanceId: actId,
					expiresAt: lk.expires_at ?? null,
				};
			}
		}

		// Fallback to /validate (e.g. if key has no activation limit or already validated)
		return await revalidatePolarLicense(cleanKey, getLocalActivationId(), organizationId, false);
	} catch {
		return {
			key: cleanKey,
			status: "invalid",
			customerEmail: "",
			validatedAt: new Date().toISOString(),
			instanceId: "",
			expiresAt: null,
		};
	}
}

/**
 * Validates a Polar.sh license key against the public Customer Portal API.
 * When `preserveOnNetworkError` is true (background periodic checks), network outages
 * keep the existing active license intact (offline grace).
 */
export async function revalidatePolarLicense(
	licenseKey: string,
	activationId = "",
	organizationId = DEFAULT_POLAR_ORGANIZATION_ID,
	preserveOnNetworkError = false,
	previousState?: LicenseState
): Promise<LicenseState> {
	const cleanKey = licenseKey.trim();
	const payload: Record<string, string> = {
		key: cleanKey,
		organization_id: organizationId,
	};
	if (activationId) {
		payload.activation_id = activationId;
	}

	try {
		const resp = await requestUrl({
			url: POLAR_VALIDATE_URL,
			method: "POST",
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json",
			},
			body: JSON.stringify(payload),
			throw: false,
		});

		if (resp.status >= 200 && resp.status < 300) {
			const data = resp.json as PolarValidateResponse | null;
			if (data?.status === "granted") {
				const actId = data?.activation?.id || activationId;
				if (actId) setLocalActivationId(actId);
				return {
					key: cleanKey,
					status: "active",
					customerEmail: data.display_key || previousState?.customerEmail || "Pro license",
					validatedAt: new Date().toISOString(),
					instanceId: actId,
					expiresAt: data.expires_at ?? null,
				};
			}

			return {
				key: cleanKey,
				status: data?.status === "revoked" || data?.status === "disabled" ? "expired" : "invalid",
				customerEmail: previousState?.customerEmail || "",
				validatedAt: new Date().toISOString(),
				instanceId: activationId,
				expiresAt: data?.expires_at ?? null,
			};
		}

		// Server error (5xx): keep offline grace during background checks
		if (resp.status >= 500 && preserveOnNetworkError && previousState) {
			return previousState;
		}

		return {
			key: cleanKey,
			status: "invalid",
			customerEmail: "",
			validatedAt: new Date().toISOString(),
			instanceId: activationId,
			expiresAt: null,
		};
	} catch {
		if (preserveOnNetworkError && previousState) {
			return previousState;
		}
		return {
			key: cleanKey,
			status: "invalid",
			customerEmail: "",
			validatedAt: new Date().toISOString(),
			instanceId: activationId,
			expiresAt: null,
		};
	}
}

/**
 * Periodically revalidates an active license every 7 days in the background.
 * Preserves active state when offline so users are never locked out on flights or trains.
 */
export async function maybeRevalidatePolarLicense(
	settings: SyncCockpitSettings
): Promise<boolean> {
	if (settings.license.status !== "active" || !settings.license.key) {
		return false;
	}
	const lastMs = Date.parse(settings.license.validatedAt || "");
	if (!Number.isNaN(lastMs) && Date.now() - lastMs < REVALIDATE_INTERVAL_MS) {
		return false;
	}

	const updated = await revalidatePolarLicense(
		settings.license.key,
		getLocalActivationId() || settings.license.instanceId,
		settings.polarOrganizationId || DEFAULT_POLAR_ORGANIZATION_ID,
		true,
		settings.license
	);

	const changed =
		updated.status !== settings.license.status ||
		updated.validatedAt !== settings.license.validatedAt;
	settings.license = updated;
	return changed;
}

export function clearLocalActivation(): void {
	setLocalActivationId("");
}
