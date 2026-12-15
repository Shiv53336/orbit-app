/**
 * Google Play Developer API: the few calls the billing function needs, over plain fetch.
 * The access token comes from the Cloud Functions service account (metadata server), so no key
 * file is kept anywhere. That account has to be invited in Play Console (store/BILLING.md).
 */

export const PACKAGE_NAME = process.env.PLAY_PACKAGE_NAME || "com.minionlabs.orbit";

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const SCOPE = "https://www.googleapis.com/auth/androidpublisher";

export interface ProductPurchase {
  /** 0 purchased, 1 cancelled, 2 pending */
  purchaseState?: number;
  /** 0 not consumed yet, 1 consumed */
  consumptionState?: number;
  /** 0 not acknowledged yet, 1 acknowledged */
  acknowledgementState?: number;
  orderId?: string;
  obfuscatedExternalAccountId?: string;
  quantity?: number;
}

export interface SubscriptionPurchase {
  subscriptionState?: string;
  acknowledgementState?: string;
  linkedPurchaseToken?: string;
  latestOrderId?: string;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: { productId?: string; expiryTime?: string; offerDetails?: { basePlanId?: string } }[];
}

export interface PlayApi {
  getProduct(productId: string, token: string): Promise<ProductPurchase>;
  acknowledgeProduct(productId: string, token: string): Promise<void>;
  getSubscription(token: string): Promise<SubscriptionPurchase>;
  acknowledgeSubscription(subscriptionId: string, token: string): Promise<void>;
}

export class PlayError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let cached: { token: string; until: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const res = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=${encodeURIComponent(SCOPE)}`, {
    headers: { "Metadata-Flavor": "Google" },
  });
  if (!res.ok) throw new PlayError(res.status, "Couldn't get a Google Play access token");
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: body.access_token, until: Date.now() + body.expires_in * 1000 };
  return cached.token;
}

async function call<T>(method: "GET" | "POST", path: string): Promise<T> {
  const res = await fetch(`${API}/${encodeURIComponent(PACKAGE_NAME)}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    ...(method === "POST" ? { body: "{}" } : {}),
  });
  const text = await res.text();
  if (!res.ok) throw new PlayError(res.status, `Google Play said ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

const enc = encodeURIComponent;

export const playApi: PlayApi = {
  getProduct: (productId, token) => call("GET", `purchases/products/${enc(productId)}/tokens/${enc(token)}`),
  acknowledgeProduct: async (productId, token) => {
    await call("POST", `purchases/products/${enc(productId)}/tokens/${enc(token)}:acknowledge`);
  },
  getSubscription: (token) => call("GET", `purchases/subscriptionsv2/tokens/${enc(token)}`),
  acknowledgeSubscription: async (subscriptionId, token) => {
    await call("POST", `purchases/subscriptions/${enc(subscriptionId)}/tokens/${enc(token)}:acknowledge`);
  },
};
