import UIKit
import UniformTypeIdentifiers

/**
 * The "Intent" entry in the iOS share sheet. It saves the shared post with the
 * device share key, shows one line over the app the user is in, and closes,
 * so they never leave what they were scrolling. Mirrors ShareSaveWorker.kt.
 *
 * Installed over expo-share-intent's controller at prebuild by
 * plugins/withBackgroundShareExtension.js.
 */
class ShareViewController: UIViewController {
  // Must match ShareReceiverModule.swift in the app.
  private let keyName = "share_key"
  private let apiUrlName = "api_url"
  private let pendingName = "pending_shares"

  private let ink = UIColor(red: 0x1B / 255, green: 0x2A / 255, blue: 0x4A / 255, alpha: 1)
  private let orange = UIColor(red: 0xE2 / 255, green: 0x55 / 255, blue: 0x1A / 255, alpha: 1)

  private let card = UIView()
  private let dot = UIView()
  private let label = UILabel()
  private var closed = false

  override func viewDidLoad() {
    super.viewDidLoad()
    // iOS shows share extensions on their own sheet, so the card sits in the
    // middle of it; the app being shared from stays open underneath.
    view.backgroundColor = .white
    buildCard()
    label.text = "Saving to Intent…"
    view.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(close)))
    Task { await save() }
  }

  // MARK: - Saving

  private func save() async {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "AppGroupIdentifier") as? String,
      let defaults = UserDefaults(suiteName: group),
      let key = defaults.string(forKey: keyName),
      let apiUrl = defaults.string(forKey: apiUrlName),
      let endpoint = URL(string: apiUrl + "/saves")
    else {
      return finish(Message.signIn, ok: false)
    }
    guard let link = await sharedLink() else {
      return finish(Message.nothing, ok: false)
    }

    let body = ["platform": platform(of: link), "source_url": link.absoluteString]
    guard let json = try? JSONSerialization.data(withJSONObject: body) else {
      return finish(Message.badLink, ok: false)
    }
    var request = URLRequest(url: endpoint, timeoutInterval: 15)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue(key, forHTTPHeaderField: "x-share-key")

    do {
      let (data, response) = try await URLSession.shared.upload(for: request, from: json)
      let code = (response as? HTTPURLResponse)?.statusCode ?? 0
      let reply = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
      switch code {
      case 201: finish(savedMessage(reply), ok: true)
      case 409: finish(duplicateMessage(reply), ok: true)
      case 401, 403:
        defaults.removeObject(forKey: keyName)
        finish(Message.signIn, ok: false)
      case 400: finish(Message.badLink, ok: false)
      case 422: finish(Message.onlyInstagram, ok: false)
      default: finish(Message.server, ok: false)
      }
    } catch {
      // No connection: iOS sends it once the phone is back online, and the app
      // also sends anything still queued the next time it opens. A repeat is
      // harmless; the server answers it with "already saved".
      var pending = defaults.stringArray(forKey: pendingName) ?? []
      pending.append(link.absoluteString)
      defaults.set(pending, forKey: pendingName)
      sendWhenOnline(request, body: json, group: group)
      finish(Message.offline, ok: true)
    }
  }

  /// A background upload outlives this extension; iOS retries it on its own.
  private func sendWhenOnline(_ request: URLRequest, body: Data, group: String) {
    guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return }
    let file = folder.appendingPathComponent("share-\(UUID().uuidString).json")
    guard (try? body.write(to: file)) != nil else { return }
    let config = URLSessionConfiguration.background(
      withIdentifier: "com.attentionspan.share.\(UUID().uuidString)")
    config.sharedContainerIdentifier = group
    let session = URLSession(configuration: config)
    session.uploadTask(with: request, fromFile: file).resume()
    session.finishTasksAndInvalidate()
  }

  /// The first web link in what was shared: a URL item, Safari's page, or text.
  private func sharedLink() async -> URL? {
    let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
    var texts: [String] = []
    for item in items {
      if let text = item.attributedContentText?.string { texts.append(text) }
      for provider in item.attachments ?? [] {
        if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
          let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) as? URL,
          isWeb(url)
        {
          return url
        }
        if provider.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier),
          let page = try? await provider.loadItem(forTypeIdentifier: UTType.propertyList.identifier, options: nil)
            as? NSDictionary,
          let results = page[NSExtensionJavaScriptPreprocessingResultsKey] as? NSDictionary,
          let base = results["baseURI"] as? String,
          let url = URL(string: base), isWeb(url)
        {
          return url
        }
        if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
          let text = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil)
            as? String
        {
          texts.append(text)
        }
      }
    }
    for text in texts {
      if let url = firstLink(in: text) { return url }
    }
    return nil
  }

  private func firstLink(in text: String) -> URL? {
    guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    else { return nil }
    let range = NSRange(text.startIndex..., in: text)
    return detector.matches(in: text, options: [], range: range)
      .compactMap(\.url)
      .first(where: isWeb)
  }

  private func isWeb(_ url: URL) -> Bool {
    let scheme = url.scheme?.lowercased()
    return scheme == "http" || scheme == "https"
  }

  /// Same rules as src/share/platform.ts.
  private func platform(of url: URL) -> String {
    let u = url.absoluteString.lowercased()
    if u.contains("instagram.com") { return "instagram" }
    if u.contains("reddit.com") || u.contains("redd.it") { return "reddit" }
    if u.contains("substack.com") { return "substack" }
    if u.contains("youtube.com") || u.contains("youtu.be") { return "youtube" }
    if u.contains("pinterest.") || u.contains("pin.it") { return "pinterest" }
    return "link"
  }

  // MARK: - Messages

  private enum Message {
    static let signIn = "Not saved: open Intent and sign in, then share again."
    static let nothing = "Not saved: there was no link to save. Share the post itself."
    static let offline = "No internet. It'll save on its own once you're back online."
    static let badLink = "Not saved: we couldn't read that link. Try sharing the post link."
    static let onlyInstagram = "Not saved: only Instagram posts for now. More apps are coming."
    static let server = "Not saved: Intent had a hiccup. Share again in a moment."
  }

  private func savedMessage(_ reply: [String: Any]?) -> String {
    var days = 7
    if let created = date(reply?["created_at"]), let expires = date(reply?["expires_at"]) {
      days = max(1, Int((expires.timeIntervalSince(created) / 86_400).rounded()))
    }
    return "Saved · fades in \(days) days unless you act on it"
  }

  private func duplicateMessage(_ reply: [String: Any]?) -> String {
    var when = "earlier"
    if let savedAt = date(reply?["saved_at"]) {
      let format = DateFormatter()
      format.dateFormat = "d MMM"
      when = format.string(from: savedAt)
    }
    switch reply?["status"] as? String {
    case "planned": return "Already in your plans (saved \(when))."
    case "distilled": return "Already in your journal (saved \(when))."
    case "done": return "You already did this one (saved \(when))."
    default: return "Already saved on \(when). It's in your inbox."
    }
  }

  private func date(_ value: Any?) -> Date? {
    guard let text = value as? String else { return nil }
    let withFraction = ISO8601DateFormatter()
    withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return withFraction.date(from: text) ?? ISO8601DateFormatter().date(from: text)
  }

  // MARK: - The one-line card

  private func buildCard() {
    card.backgroundColor = ink
    card.layer.cornerRadius = 22
    card.translatesAutoresizingMaskIntoConstraints = false
    dot.backgroundColor = orange
    dot.layer.cornerRadius = 4
    dot.translatesAutoresizingMaskIntoConstraints = false
    label.textColor = .white
    label.font = .systemFont(ofSize: 15, weight: .semibold)
    label.numberOfLines = 0
    label.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(card)
    card.addSubview(dot)
    card.addSubview(label)
    let safe = view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      card.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16),
      card.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -16),
      card.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
      dot.widthAnchor.constraint(equalToConstant: 8),
      dot.heightAnchor.constraint(equalToConstant: 8),
      dot.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
      dot.centerYAnchor.constraint(equalTo: label.centerYAnchor),
      label.leadingAnchor.constraint(equalTo: dot.trailingAnchor, constant: 12),
      label.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
      label.topAnchor.constraint(equalTo: card.topAnchor, constant: 16),
      label.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -16),
    ])
  }

  private func finish(_ message: String, ok: Bool) {
    label.text = message
    dot.backgroundColor = ok ? orange : UIColor(red: 0xB3 / 255, green: 0x26 / 255, blue: 0x1E / 255, alpha: 1)
    // Errors stay up a little longer so there's time to read them.
    DispatchQueue.main.asyncAfter(deadline: .now() + (ok ? 1.6 : 2.8)) { [weak self] in
      self?.close()
    }
  }

  @objc private func close() {
    guard !closed else { return }
    closed = true
    extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
  }
}
