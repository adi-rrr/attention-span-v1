// iOS: apps built with the iOS 27 SDK (Xcode 27) must use the scene life
// cycle or iOS refuses to launch them. Expo SDK 57's app template still makes
// its window in the app delegate, so this moves that into a SceneDelegate and
// passes deep links and universal links through to the app delegate as before.
const { withAppDelegate, withInfoPlist } = require("expo/config-plugins");

const START_IN_APP_DELEGATE = `#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif`;

const SCENE_DELEGATE = `
// withSceneLifecycle: the window lives in the scene (required from iOS 27).
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
      let app = UIApplication.shared.delegate as? AppDelegate,
      let factory = app.reactNativeFactory
    else { return }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    app.window = window
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: app.launchOptions)

    // A link or universal link that launched the app.
    if let url = connectionOptions.urlContexts.first?.url {
      _ = app.application(UIApplication.shared, open: url, options: [:])
    }
    if let activity = connectionOptions.userActivities.first {
      _ = app.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
    }
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let url = URLContexts.first?.url,
      let app = UIApplication.shared.delegate as? AppDelegate
    else { return }
    _ = app.application(UIApplication.shared, open: url, options: [:])
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    guard let app = UIApplication.shared.delegate as? AppDelegate else { return }
    _ = app.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }
}
`;

function withSceneAppDelegate(config) {
  return withAppDelegate(config, (config) => {
    let src = config.modResults.contents;
    if (src.includes("class SceneDelegate")) return config;
    if (config.modResults.language !== "swift" || !src.includes(START_IN_APP_DELEGATE)) {
      throw new Error(
        "[withSceneLifecycle] AppDelegate.swift no longer matches the expected Expo template; update the plugin.",
      );
    }
    src = src.replace(
      START_IN_APP_DELEGATE,
      "    // iOS 27: the window and React Native start in SceneDelegate.\n" +
        "    self.launchOptions = launchOptions",
    );
    src = src.replace(
      "  var reactNativeFactory: RCTReactNativeFactory?\n",
      "  var reactNativeFactory: RCTReactNativeFactory?\n" +
        "  var launchOptions: [UIApplication.LaunchOptionsKey: Any]?\n",
    );
    config.modResults.contents = src + SCENE_DELEGATE;
    return config;
  });
}

function withSceneManifest(config) {
  return withInfoPlist(config, (config) => {
    config.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "$(PRODUCT_MODULE_NAME).SceneDelegate",
          },
        ],
      },
    };
    return config;
  });
}

module.exports = function withSceneLifecycle(config) {
  return withSceneManifest(withSceneAppDelegate(config));
};
