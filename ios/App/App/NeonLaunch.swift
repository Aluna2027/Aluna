import UIKit
import Capacitor
import WebKit

class AlunaBridgeViewController: CAPBridgeViewController {
    private static var coldStart = true
    private var launchCover: NeonLaunchView?
    private var readiness: NSKeyValueObservation?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView else { return }
        webView.backgroundColor = .black
        webView.underPageBackgroundColor = .black
        guard Self.coldStart else { return }
        Self.coldStart = false

        let cover = NeonLaunchView(frame: view.bounds)
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        launchCover = cover
        view.addSubview(cover)

        readiness = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] _, update in
            guard (update.newValue ?? 0) >= 1 else { return }
            DispatchQueue.main.async { self?.finishNeonLaunch() }
        }
        // Keep the WebView running immediately and bound the cover even if networking stalls.
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.4) { [weak self] in
            self?.finishNeonLaunch()
        }
    }

    func finishNeonLaunch() {
        readiness?.invalidate()
        readiness = nil
        launchCover?.removeFromSuperview()
        launchCover = nil
    }
}

private final class NeonLaunchView: UIView {
    private static let delay = 0.145
    private static let fade = 0.200
    private static let duration = 4 * delay + fade
    private static let maxFrameStep = 0.050
    // Feather the illumination in the spaces between the approved letters.
    private static let stops: [CGFloat] = [
        0, 240 / 1024, 248 / 1024, 402 / 1024, 407 / 1024,
        583 / 1024, 593 / 1024, 786 / 1024, 796 / 1024, 1
    ]
    private let logo = UIImage(named: "NeonLaunch")
    private let reduceMotion = UIAccessibility.isReduceMotionEnabled
    private var lastFrameAt: CFTimeInterval?
    private var elapsed: CFTimeInterval = 0
    private var displayLink: CADisplayLink?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .black
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
    }

    required init?(coder: NSCoder) { return nil }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil else {
            displayLink?.invalidate()
            displayLink = nil
            return
        }
        guard lastFrameAt == nil else { return }
        if !reduceMotion {
            displayLink = CADisplayLink(target: self, selector: #selector(renderFrame))
            displayLink?.add(to: .main, forMode: .common)
        }
        setNeedsDisplay()
    }

    @objc private func renderFrame() {
        setNeedsDisplay()
    }

    override func draw(_ rect: CGRect) {
        guard let logo else { return }
        let frameAt = CACurrentMediaTime()
        if let previous = lastFrameAt {
            // Startup can block rendering. Keep the next frame from skipping letters.
            elapsed += min(Self.maxFrameStep, frameAt - previous)
        } else {
            #if DEBUG
            NSLog("%@", reduceMotion ? "AlunaStartup static reduced motion" : "AlunaStartup ignition started")
            #endif
        }
        lastFrameAt = frameAt
        let width = min(min(bounds.width, bounds.height) * 0.74, 420)
        let height = width * logo.size.height / logo.size.width
        let imageRect = CGRect(x: bounds.midX - width / 2, y: bounds.midY - height / 2,
                               width: width, height: height)
        logo.draw(in: imageRect)
        guard !reduceMotion, let context = UIGraphicsGetCurrentContext() else { return }
        if elapsed >= Self.duration {
            displayLink?.invalidate()
            displayLink = nil
            return
        }

        let colors = (0..<5).flatMap { letter in
            let progress = min(1, max(0, (elapsed - Double(letter) * Self.delay) / Self.fade))
            let intensity = progress * progress * (3 - 2 * progress)
            let shade = UIColor(white: 0, alpha: CGFloat(1 - intensity)).cgColor
            return [shade, shade]
        }
        guard let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
                                        colors: colors as CFArray, locations: Self.stops) else { return }
        context.saveGState()
        context.clip(to: imageRect)
        context.drawLinearGradient(gradient, start: CGPoint(x: imageRect.minX, y: 0),
                                   end: CGPoint(x: imageRect.maxX, y: 0), options: [])
        context.restoreGState()
    }
}
