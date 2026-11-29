import { AppState } from "react-native";
import { API_URL, ApiError, api } from "../api";
import {
  backgroundSharingAvailable,
  clearShareKey,
  getPendingShares,
  getShareKey,
  removePendingShares,
  setShareKey,
} from "../../modules/share-receiver";
import { createSave } from "./createSave";
import { detectPlatform } from "./platform";

/**
 * After sign-in, give the phone's invisible share receiver its own key, so
 * shares save in the background without opening the app. Android and iOS.
 */
export async function ensureShareKey(): Promise<void> {
  if (!backgroundSharingAvailable) return;
  watchPendingShares();
  void sendPendingShares();
  const existing = getShareKey();
  if (existing) {
    // The API address can change (a new build, or the dev Mac's IP), so
    // refresh it every launch or background shares go to a dead address.
    setShareKey(existing, API_URL);
    return;
  }
  const { key } = await api<{ key: string }>("/share-keys", { method: "POST" });
  setShareKey(key, API_URL);
}

/** On sign-out: revoke the key on the server (best effort) and forget it here. */
export async function releaseShareKey(): Promise<void> {
  const key = getShareKey();
  clearShareKey();
  if (!key) return;
  await api("/share-keys/revoke", {
    method: "POST",
    body: JSON.stringify({ key }),
  }).catch(() => {
    /* Offline or already signed out: the key is gone from this phone anyway. */
  });
}

/** The session ended on its own: drop the key so the next account gets its own. */
export function forgetShareKey(): void {
  clearShareKey();
}

let watching = false;

/** iOS: also send queued shares whenever the app comes back to the front. */
function watchPendingShares(): void {
  if (watching) return;
  watching = true;
  AppState.addEventListener("change", (state) => {
    if (state === "active") void sendPendingShares();
  });
}

/**
 * iOS: send links the share extension queued while offline. A link leaves the
 * queue once the server has answered for it ("saved", "already saved", or a
 * link it won't take); no connection or a server error keeps it for next time.
 */
async function sendPendingShares(): Promise<void> {
  const links = getPendingShares();
  if (links.length === 0) return;
  const answered: string[] = [];
  for (const link of links) {
    try {
      await createSave({ platform: detectPlatform(link), source_url: link });
      answered.push(link);
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) answered.push(link);
    }
  }
  removePendingShares(answered);
}
