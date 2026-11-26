import { getDb } from "./db";
import { decrypt, encrypt } from "./crypto";
import { safeMessage } from "./errors";
import { settings, type LinkedInAccount } from "./models";

const VERSIONS = ["202611", "202610", "202601", "202602"];
let resolvedVersion = process.env.LINKEDIN_API_VERSION || VERSIONS[0];

export function linkedInAppConfigured(): boolean {
  return Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
}

export function redirectUri(origin: string): string {
  return process.env.LINKEDIN_REDIRECT_URI || `${origin}/api/auth/linkedin/callback`;
}

export function authorizationUrl(origin: string, state: string): string {
  const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", process.env.LINKEDIN_CLIENT_ID || "");
  url.searchParams.set("redirect_uri", redirectUri(origin));
  url.searchParams.set("state", state);
  url.searchParams.set("scope", "openid profile w_member_social");
  return url.toString();
}

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
  error_description?: string;
};

async function requestToken(body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await response.json()) as TokenResponse;
  if (!response.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `LinkedIn token request failed (${response.status})`);
  }
  return json;
}

export async function exchangeCode(origin: string, code: string): Promise<void> {
  const token = await requestToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(origin),
      client_id: process.env.LINKEDIN_CLIENT_ID || "",
      client_secret: process.env.LINKEDIN_CLIENT_SECRET || "",
    }),
  );
  await saveToken(token);
}

async function saveToken(token: TokenResponse, previous?: LinkedInAccount | null): Promise<void> {
  const accessToken = token.access_token;
  if (!accessToken) throw new Error("LinkedIn did not return an access token");
  const profile = await linkedInProfile(accessToken);
  const db = await getDb();
  const account: LinkedInAccount = {
    accessTokenEnc: encrypt(accessToken),
    refreshTokenEnc: token.refresh_token
      ? encrypt(token.refresh_token)
      : previous?.refreshTokenEnc || null,
    expiresAt: new Date(Date.now() + (token.expires_in || 5184000) * 1000),
    personUrn: profile.personUrn,
    name: profile.name,
  };
  await settings(db).updateOne({ _id: "app" }, { $set: { linkedin: account } }, { upsert: true });
}

async function linkedInProfile(accessToken: string): Promise<{ personUrn: string; name: string }> {
  const response = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = (await response.json()) as { sub?: string; name?: string; message?: string };
  if (!response.ok || !json.sub) {
    throw new Error(json.message || "LinkedIn did not return the signed-in member");
  }
  return {
    personUrn: json.sub.startsWith("urn:") ? json.sub : `urn:li:person:${json.sub}`,
    name: json.name || "LinkedIn member",
  };
}

export async function getAccount(): Promise<LinkedInAccount | null> {
  const db = await getDb();
  const doc = await settings(db).findOne({ _id: "app" });
  return doc?.linkedin || null;
}

export async function accessToken(account: LinkedInAccount): Promise<string> {
  const expiresSoon = account.expiresAt.getTime() - Date.now() < 1000 * 60 * 60 * 24;
  if (expiresSoon && account.refreshTokenEnc) {
    try {
      const token = await requestToken(
        new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: decrypt(account.refreshTokenEnc),
          client_id: process.env.LINKEDIN_CLIENT_ID || "",
          client_secret: process.env.LINKEDIN_CLIENT_SECRET || "",
        }),
      );
      await saveToken(token, account);
      return token.access_token || decrypt(account.accessTokenEnc);
    } catch (error) {
      console.error("LinkedIn refresh failed:", safeMessage(error));
    }
  }
  return decrypt(account.accessTokenEnc);
}

async function linkedInFetch(token: string, url: string, init: RequestInit): Promise<Response> {
  const versions = [resolvedVersion, ...VERSIONS.filter((version) => version !== resolvedVersion)];
  let last: Response | null = null;
  for (const version of versions) {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("LinkedIn-Version", version);
    headers.set("X-Restli-Protocol-Version", "2.0.0");
    const response = await fetch(url, { ...init, headers });
    if (response.status === 426) {
      last = response;
      continue;
    }
    resolvedVersion = version;
    return response;
  }
  return last as Response;
}

function escapeLittleText(value: string): string {
  return value.replace(/[|{}@\[\]()<>#\\*_~]/g, (character) => `\\${character}`);
}

export async function publishImagePost(input: {
  account: LinkedInAccount;
  token: string;
  caption: string;
  image: Buffer;
  mime: string;
}): Promise<string> {
  const init = await linkedInFetch(input.token, "https://api.linkedin.com/rest/images?action=initializeUpload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initializeUploadRequest: { owner: input.account.personUrn } }),
  });
  const initJson = (await init.json()) as {
    value?: { uploadUrl?: string; image?: string };
    message?: string;
  };
  if (!init.ok || !initJson.value?.uploadUrl || !initJson.value.image) {
    throw new Error(initJson.message || `LinkedIn image registration failed (${init.status})`);
  }

  const upload = await fetch(initJson.value.uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${input.token}`,
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(input.image),
  });
  if (!upload.ok) {
    const detail = await upload.text();
    throw new Error(`LinkedIn image upload failed (${upload.status}) ${detail.slice(0, 180)}`);
  }

  const commentary = escapeLittleText(input.caption.trim() || " ");
  const payload = {
    author: input.account.personUrn,
    commentary,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    content: {
      media: {
        id: initJson.value.image,
        altText: (input.caption.trim() || "Image").slice(0, 300),
      },
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  let lastError = "LinkedIn did not accept the post";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 2500));
    const response = await linkedInFetch(input.token, "https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (response.status === 201) {
      return response.headers.get("x-restli-id") || initJson.value.image;
    }
    const detail = await response.text();
    lastError = `LinkedIn post failed (${response.status}) ${detail.slice(0, 280)}`;
    if (response.status !== 422) break;
  }
  throw new Error(lastError);
}
