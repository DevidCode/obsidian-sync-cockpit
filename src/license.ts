import { requestUrl } from "obsidian";
import type { LicenseState, ProFeature, SyncCockpitSettings } from "./types";

const LEMON_VALIDATE_URL = "https://api.lemonsqueezy.com/v1/licenses/validate";
const LEMON_ACTIVATE_URL = "https://api.lemonsqueezy.com/v1/licenses/activate";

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

/**
 * Validates and activates a Lemon Squeezy license key via Obsidian's requestUrl().
 * Only makes a network request when the user explicitly enters/validates a license key.
 */
export async function activateLemonLicense(
	licenseKey: string,
	instanceName: string,
	expectedProductId?: string
): Promise<LicenseState> {
	const cleanKey = licenseKey.trim();
	if (!cleanKey) {
		return {
			key: "",
			status: "free",
			customerEmail: "",
			validatedAt: "",
			instanceId: "",
			expiresAt: null,
		};
	}

	const body = new URLSearchParams({
		license_key: cleanKey,
		instance_name: instanceName || "Obsidian",
	}).toString();

	try {
		const resp = await requestUrl({
			url: LEMON_ACTIVATE_URL,
			method: "POST",
			headers: {
				Accept: "application/json",
				"Content-Type": "application/x-www-form-urlencoded",
			},
			body,
			throw: false,
		});

		const data = resp.json as {
			activated?: boolean;
			valid?: boolean;
			meta?: { product_id?: number | string; customer_email?: string };
			license_key?: { status?: string; expires_at?: string | null };
			instance?: { id?: string };
		} | null;

		const productMatches =
			!expectedProductId ||
			String(data?.meta?.product_id ?? "") === String(expectedProductId);

		if (resp.status === 200 && (data?.activated || data?.valid) && productMatches) {
			return {
				key: cleanKey,
				status: "active",
				customerEmail: data?.meta?.customer_email || "Pro user",
				validatedAt: new Date().toISOString(),
				instanceId: data?.instance?.id || "",
				expiresAt: data?.license_key?.expires_at ?? null,
			};
		}

		// If already activated at max seats or re-activating same device, fallback to /validate
		return await revalidateLemonLicense(cleanKey, data?.instance?.id || "", expectedProductId);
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

export async function revalidateLemonLicense(
	licenseKey: string,
	instanceId = "",
	expectedProductId?: string
): Promise<LicenseState> {
	const cleanKey = licenseKey.trim();
	const params = new URLSearchParams({ license_key: cleanKey });
	if (instanceId) params.set("instance_id", instanceId);

	try {
		const resp = await requestUrl({
			url: LEMON_VALIDATE_URL,
			method: "POST",
			headers: {
				Accept: "application/json",
				"Content-Type": "application/x-www-form-urlencoded",
			},
			body: params.toString(),
			throw: false,
		});

		const data = resp.json as {
			valid?: boolean;
			meta?: { product_id?: number | string; customer_email?: string };
			license_key?: { status?: string; expires_at?: string | null };
			instance?: { id?: string };
		} | null;

		const productMatches =
			!expectedProductId ||
			String(data?.meta?.product_id ?? "") === String(expectedProductId);

		if (resp.status === 200 && data?.valid && productMatches) {
			return {
				key: cleanKey,
				status: "active",
				customerEmail: data?.meta?.customer_email || "Pro user",
				validatedAt: new Date().toISOString(),
				instanceId: data?.instance?.id || instanceId,
				expiresAt: data?.license_key?.expires_at ?? null,
			};
		}

		return {
			key: cleanKey,
			status: data?.license_key?.status === "expired" ? "expired" : "invalid",
			customerEmail: data?.meta?.customer_email || "",
			validatedAt: new Date().toISOString(),
			instanceId,
			expiresAt: data?.license_key?.expires_at ?? null,
		};
	} catch {
		return {
			key: cleanKey,
			status: "invalid",
			customerEmail: "",
			validatedAt: new Date().toISOString(),
			instanceId,
			expiresAt: null,
		};
	}
}
