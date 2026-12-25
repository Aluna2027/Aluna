import UIKit
import Capacitor
import WebKit

class AlunaBridgeViewController: CAPBridgeViewController {
    private static var coldStart = true
    private var launchCover: NeonLaunchView?
    private var readiness: NSKeyValueObservation?
    private var presentationComplete = false
    private var webViewReady = false
    private var startupTimedOut = false

    var isShowingNeonLaunch: Bool { launchCover != nil }

    func previewAccessRequired() {
        webViewReady = true
        advanceStartup()
    }

    private func advanceStartup() {
        if presentationComplete && (webViewReady || startupTimedOut) {
            finishNeonLaunch()
        }
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView else { return }
        webView.backgroundColor = .black
        webView.underPageBackgroundColor = .black
        guard Self.coldStart else { return }
        Self.coldStart = false

        let cover = NeonLaunchView(frame: view.bounds)
        cover.onPresentationComplete = { [weak self] in
            self?.presentationComplete = true
            self?.advanceStartup()
        }
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        launchCover = cover
        view.addSubview(cover)

        readiness = webView.observe(\.estimatedProgress, options: [.initial, .new]) { [weak self] _, update in
            guard (update.newValue ?? 0) >= 1 else { return }
            DispatchQueue.main.async {
                self?.webViewReady = true
                self?.advanceStartup()
            }
        }
        // Keep the WebView running immediately and bound the cover even if networking stalls.
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.4) { [weak self] in
            self?.startupTimedOut = true
            self?.advanceStartup()
        }
    }

    func finishNeonLaunch() {
        guard let cover = launchCover else { return }
        readiness?.invalidate()
        readiness = nil
        cover.removeFromSuperview()
        launchCover = nil
        #if DEBUG
        NSLog("AlunaStartup cover removed")
        #endif
        neonLaunchDidFinish()
    }

    func neonLaunchDidFinish() {}
}

private final class NeonLaunchView: UIView {
    private static let delay = 0.140
    private static let fade = 0.190
    private static let duration = 0.750
    private static let finalHold = 0.300
    // Feather the illumination in the spaces between the approved letters.
    private static let stops: [NSNumber] = ([
        0, 240 / 1024, 248 / 1024, 402 / 1024, 407 / 1024,
        583 / 1024, 593 / 1024, 786 / 1024, 796 / 1024, 1
    ] as [Double]).map { NSNumber(value: $0) }
    private let logoView = UIImageView(image: UIImage(named: "NeonLaunch"))
    private let shade = CAGradientLayer()
    private let reduceMotion = UIAccessibility.isReduceMotionEnabled
    private var started = false
    var onPresentationComplete: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .black
        accessibilityElementsHidden = true
        addSubview(logoView)
        shade.startPoint = CGPoint(x: 0, y: 0.5)
        shade.endPoint = CGPoint(x: 1, y: 0.5)
        shade.locations = Self.stops
        shade.colors = Self.shades(at: reduceMotion ? Self.duration : 0)
        logoView.layer.addSublayer(shade)
    }

    required init?(coder: NSCoder) { return nil }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard let size = logoView.image?.size else { return }
        let width = min(min(bounds.width, bounds.height) * 0.74, 420)
        let height = width * size.height / size.width
        logoView.frame = CGRect(x: bounds.midX - width / 2, y: bounds.midY - height / 2,
                                width: width, height: height)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        shade.frame = logoView.bounds
        CATransaction.commit()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil, !started else { return }
        started = true
        DispatchQueue.main.async { [weak self] in self?.startPresentation() }
    }

    private func startPresentation() {
        guard window != nil else { return }
        guard logoView.image != nil else {
            onPresentationComplete?()
            return
        }
        #if DEBUG
        NSLog("%@", reduceMotion ? "AlunaStartup static reduced motion" : "AlunaStartup ignition started")
        #endif
        if reduceMotion {
            holdFullLogo()
            return
        }

        // Let the compositor interpolate the gradient while WebKit initializes on the main thread.
        let ignition = CAKeyframeAnimation(keyPath: "colors")
        ignition.duration = Self.duration
        ignition.values = (0...45).map { Self.shades(at: Self.duration * Double($0) / 45) }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        CATransaction.setCompletionBlock { [weak self] in self?.holdFullLogo() }
        shade.colors = Self.shades(at: Self.duration)
        shade.add(ignition, forKey: "ignition")
        CATransaction.commit()
    }

    private func holdFullLogo() {
        guard window != nil else { return }
        #if DEBUG
        NSLog("AlunaStartup logo fully lit")
        #endif
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.finalHold) { [weak self] in
            guard let self, self.window != nil else { return }
            self.onPresentationComplete?()
            self.onPresentationComplete = nil
        }
    }

    private static func shades(at elapsed: CFTimeInterval) -> [CGColor] {
        (0..<5).flatMap { letter in
            let progress = min(1, max(0, (elapsed - Double(letter) * Self.delay) / Self.fade))
            let intensity = progress * progress * (3 - 2 * progress)
            let shade = UIColor(white: 0, alpha: CGFloat(1 - intensity)).cgColor
            return [shade, shade]
        }
    }
}
