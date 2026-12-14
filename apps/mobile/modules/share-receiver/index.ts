import { requireOptionalNativeModule } from "expo";

type ShareReceiverNative = {
  setShareKey(key: string, apiUrl: string): void;
  getShareKey(): string | null;
  clearShareKey(): void;
  /** iOS only: links the share extension queued while offline. */
  getPendingShares?(): string[];
  removePendingShares?(sent: string[]): void;
};

/** Android and iOS; null on web and in builds without the native module. */
const Native = requireOptionalNativeModule<ShareReceiverNative>("ShareReceiver");

export const backgroundSharingAvailable = Native != null;

export function setShareKey(key: string, apiUrl: string) {
  Native?.setShareKey(key, apiUrl);
}

export function getShareKey(): string | null {
  return Native?.getShareKey() ?? null;
}

export function clearShareKey() {
  Native?.clearShareKey();
}

export function getPendingShares(): string[] {
  return Native?.getPendingShares?.() ?? [];
}

export function removePendingShares(sent: string[]) {
  Native?.removePendingShares?.(sent);
}
