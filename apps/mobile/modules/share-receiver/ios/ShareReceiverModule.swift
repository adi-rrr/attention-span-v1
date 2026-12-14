import ExpoModulesCore

/**
 * Lets the app hand the share extension its key, and take it back. Both live
 * in the app group's shared defaults, the only storage the extension can read.
 */
public class ShareReceiverModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ShareReceiver")

    Function("setShareKey") { (key: String, apiUrl: String) in
      let defaults = Self.groupDefaults()
      defaults?.set(key, forKey: Self.keyName)
      defaults?.set(apiUrl.hasSuffix("/") ? String(apiUrl.dropLast()) : apiUrl, forKey: Self.apiUrlName)
    }

    Function("getShareKey") { () -> String? in
      Self.groupDefaults()?.string(forKey: Self.keyName)
    }

    Function("clearShareKey") {
      Self.groupDefaults()?.removeObject(forKey: Self.keyName)
    }

    // Links shared while offline, for the app to send.
    Function("getPendingShares") { () -> [String] in
      Self.removeOldUploadFiles()
      return Self.groupDefaults()?.stringArray(forKey: Self.pendingName) ?? []
    }

    Function("removePendingShares") { (sent: [String]) in
      let defaults = Self.groupDefaults()
      let left = (defaults?.stringArray(forKey: Self.pendingName) ?? []).filter { !sent.contains($0) }
      defaults?.set(left, forKey: Self.pendingName)
    }
  }

  /// The extension's offline uploads leave their request bodies behind.
  static func removeOldUploadFiles() {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "AppGroupIdentifier") as? String,
      let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
      let files = try? FileManager.default.contentsOfDirectory(
        at: folder, includingPropertiesForKeys: [.contentModificationDateKey])
    else { return }
    let dayAgo = Date().addingTimeInterval(-86_400)
    for file in files where file.lastPathComponent.hasPrefix("share-") {
      let modified = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
      if let modified, modified < dayAgo { try? FileManager.default.removeItem(at: file) }
    }
  }

  // Must match ShareViewController.swift in the share extension.
  static let keyName = "share_key"
  static let apiUrlName = "api_url"
  static let pendingName = "pending_shares"

  static func groupDefaults() -> UserDefaults? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "AppGroupIdentifier") as? String
    else { return nil }
    return UserDefaults(suiteName: group)
  }
}
