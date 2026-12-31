import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.backgroundColor = .black
        window?.rootViewController = PreviewBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        (window?.rootViewController as? AlunaBridgeViewController)?.finishNeonLaunch()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? PreviewBridgeViewController)?.resumePreview()
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}


private final class PreviewBridgeViewController: AlunaBridgeViewController {
    private var previewHost: String?
    private var needsPreviewLink = false

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let bridge = bridge else { return }
        let server = bridge.config.serverURL
        guard server.scheme == "https", server.user == nil, server.password == nil,
              server.port == nil || server.port == 443, let host = server.host,
              host == "aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app" ||
                host.range(of: #"^aluna-global-network-demo-[a-z0-9]{7,16}-frank-7164\.vercel\.app$"#,
                           options: .regularExpression) != nil else { return }
        previewHost = host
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

    func resumePreview() {
        if needsPreviewLink {
            presentPreviewPrompt()
            return
        }
        guard previewHost != nil, presentedViewController == nil,
              let config = bridge?.config, let webView, let errorURL = config.errorPathURL,
              webView.url == errorURL else { return }
        // Restart at the configured entry point without replaying the failed request.
        webView.load(URLRequest(url: config.appStartServerURL))
    }

    private func presentPreviewPrompt(invalidLink: Bool = false) {
        guard needsPreviewLink, !isShowingNeonLaunch, viewIfLoaded?.window?.windowScene?.activationState == .foregroundActive,
              presentedViewController == nil,
              let host = previewHost else { return }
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
        prompt.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in
            self?.needsPreviewLink = true
        })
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
