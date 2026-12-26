import UIKit
import Capacitor
#if DEBUG
import WebKit
#endif

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.backgroundColor = .black
        #if DEBUG
        window?.rootViewController = PreviewBridgeViewController()
        #else
        window?.rootViewController = AlunaBridgeViewController()
        #endif
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        (window?.rootViewController as? AlunaBridgeViewController)?.finishNeonLaunch()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        #if DEBUG
        (window?.rootViewController as? PreviewBridgeViewController)?.presentPreviewPrompt()
        #endif
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}


#if DEBUG
private final class PreviewBridgeViewController: AlunaBridgeViewController {
    private var needsPreviewLink = false

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let bridge = bridge, let host = bridge.config.serverURL.host,
              host == "aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app" ||
                host.range(of: #"^aluna-global-network-demo-[a-z0-9]{7,16}-frank-7164\.vercel\.app$"#,
                           options: .regularExpression) != nil else { return }
        let protection = PreviewProtection()
        protection.onAuthentication = { [weak self] in
            DispatchQueue.main.async {
                self?.needsPreviewLink = true
                self?.previewAccessRequired()
                self?.presentPreviewPrompt()
            }
        }
        bridge.registerPluginInstance(protection)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        presentPreviewPrompt()
    }

    override func neonLaunchDidFinish() {
        presentPreviewPrompt()
    }

    fileprivate func presentPreviewPrompt(invalidLink: Bool = false) {
        guard needsPreviewLink, !isShowingNeonLaunch, viewIfLoaded?.window?.windowScene?.activationState == .foregroundActive,
              presentedViewController == nil,
              let host = bridge?.config.serverURL.host else { return }
        needsPreviewLink = false
        let message = invalidLink
            ? "Choose a share link for " + host + "."
            : "Paste a temporary Vercel share link for this exact Preview host. The link stays in this WebView."
        let prompt = UIAlertController(title: "Protected Aluna Preview", message: message, preferredStyle: .alert)
        prompt.addTextField { field in
            field.placeholder = "Vercel share link"
            field.isSecureTextEntry = true
            field.autocapitalizationType = .none
            field.autocorrectionType = .no
        }
        prompt.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        prompt.addAction(UIAlertAction(title: "Open Preview", style: .default) { [weak self, weak prompt] _ in
            let field = prompt?.textFields?.first
            let value = field?.text ?? ""
            field?.text = nil
            if let url = Self.shareLink(value, host: host) {
                self?.webView?.load(URLRequest(url: url))
            } else {
                // Let the first alert finish dismissing before replacing it.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
                    self?.needsPreviewLink = true
                    self?.presentPreviewPrompt(invalidLink: true)
                }
            }
        })
        present(prompt, animated: true) {
            NSLog("Aluna Preview access prompt displayed")
        }
    }

    static func shareLink(_ input: String, host: String) -> URL? {
        guard input.utf8.count <= 4096,
              let parts = URLComponents(string: input.trimmingCharacters(in: .whitespacesAndNewlines)),
              parts.scheme == "https", parts.host == host,
              parts.user == nil, parts.password == nil, parts.port == nil || parts.port == 443,
              parts.fragment == nil, ["", "/", "/login"].contains(parts.percentEncodedPath),
              let query = parts.percentEncodedQuery,
              query.range(of: #"^_vercel_share=[A-Za-z0-9._~+%=-]{1,2048}$"#, options: .regularExpression) != nil
        else { return nil }
        return parts.url
    }
}

private final class PreviewProtection: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AlunaPreviewProtection"
    let jsName = "AlunaPreviewProtection"
    let pluginMethods: [CAPPluginMethod] = []
    var onAuthentication: (() -> Void)?

    override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard navigationAction.targetFrame?.isMainFrame == true,
              let url = navigationAction.request.url, url.scheme == "https", url.host == "vercel.com",
              url.user == nil, url.password == nil, url.port == nil || url.port == 443,
              url.path == "/sso-api" else { return nil }
        onAuthentication?()
        return true
    }
}
#endif
