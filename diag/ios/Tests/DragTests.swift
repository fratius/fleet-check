import XCTest

/// Drags on the van's 3D model as a finger does, with no pause before the movement, slow to very fast.
final class DragTests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "host.exp.Exponent")
  let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let env = ProcessInfo.processInfo.environment
  var shots = 0

  func say(_ s: String) {
    let line = "RESULT | \(env["VARIANT"] ?? "?") | \(s)\n"
    print(line, terminator: "")
    let file = (env["OUT"] ?? "/tmp") + "/results.txt"
    if let h = FileHandle(forWritingAtPath: file) { h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); h.closeFile() } else { try? line.write(toFile: file, atomically: true, encoding: .utf8) }
  }
  func shot(_ name: String) {
    shots += 1
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(env["OUT"] ?? "/tmp")/\(env["VARIANT"] ?? "x")-\(String(format: "%02d", shots))-\(name).png"))
  }
  var front: XCUIElement { app.buttons["Front"].firstMatch }
  func has(_ text: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch }
  func pt(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
  func model() -> CGRect { let f = front.frame, x = f.minX - 7; return CGRect(x: x, y: f.minY - 7, width: app.frame.width - 2 * x, height: 340) }
  /// The part of the model that can be seen, as a picture.
  func picture() -> Data {
    let m = model(), img = XCUIScreen.main.screenshot().image, k = img.scale
    let top = max(m.minY + 60, 130)
    let r = CGRect(x: (m.minX + 10) * k, y: top * k, width: (m.width - 20) * k, height: max(50, m.maxY - 45 - top) * k)
    guard let c = img.cgImage?.cropping(to: r) else { return Data() }
    return UIImage(cgImage: c).pngData() ?? Data()
  }
  func openVan() -> Bool {
    let end = Date().addingTimeInterval(300)
    var n = 0
    while Date() < end {
      if front.exists { break }
      for b in ["Open", "Allow"] where springboard.buttons[b].exists { springboard.buttons[b].tap() }
      let cards = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "QUIET 5"))
      if let card = cards.allElementsBoundByIndex.last(where: { $0.isHittable && $0.frame.height < 500 }) { card.tap(); if front.waitForExistence(timeout: 20) { break }; shot("card-tapped"); continue }
      let tab = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Fleet")).allElementsBoundByIndex.last(where: { $0.isHittable && $0.frame.minY > app.frame.height - 130 })
      if let t = tab, n % 3 == 1 { t.tap(); sleep(2) }
      for b in ["Try again", "Continue", "Close", "Dismiss", "Reload"] where app.buttons[b].exists { app.buttons[b].firstMatch.tap(); sleep(1) }
      n += 1
      if n % 15 == 0 { shot("waiting") }
      sleep(2)
    }
    guard front.exists else { say("the van's page didn't open"); shot("not-open"); print(app.debugDescription.prefix(6000)); return false }
    let ready = has("Drag to turn")
    if !ready.waitForExistence(timeout: 90) { say("the 3D model isn't on (pictures only)") }
    sleep(2)
    return true
  }
  func scrollBy(_ d: CGFloat) { let m = model(); pt(m.midX, min(m.maxY + 150, app.frame.height - 160)).press(forDuration: 0.05, thenDragTo: pt(m.midX, min(m.maxY + 150, app.frame.height - 160) - d), withVelocity: 300, thenHoldForDuration: 0.3); sleep(1) }
  var home: CGFloat = 0
  /// The page back at its top, with a finger below the model.
  func top() { var n = 0; while front.exists && front.frame.minY < home - 2 && n < 4 { pt(200, 500).press(forDuration: 0, thenDragTo: pt(200, 770), withVelocity: 1500, thenHoldForDuration: 0); sleep(1); n += 1 } }
  func drag(_ name: String, _ u: CGFloat, _ v: CGFloat, _ dx: CGFloat, _ dy: CGFloat, _ speed: CGFloat) {
    guard front.exists || openVan() else { return }
    top()
    if dy > 100 { scrollBy(50) }
    let m = model(), was = picture(), y0 = front.frame.minY
    let x = m.minX + m.width * u, y = m.minY + m.height * v
    pt(x, y).press(forDuration: 0, thenDragTo: pt(x + dx, y + dy), withVelocity: XCUIGestureVelocity(speed), thenHoldForDuration: 0)
    usleep(1_400_000)
    if !front.exists { say("\(name), \(Int(speed)) pt/s: WENT BACK to Fleet"); shot("back"); return }
    let moved = Int((front.frame.minY - y0).rounded())
    say("\(name), \(Int(speed)) pt/s: page moved \(moved) pt, van \(picture() == was ? "DID NOT TURN" : "turned")")
  }

  func testDrags() {
    continueAfterFailure = true
    app.activate()
    guard openVan() else { return }
    say("iOS \(UIDevice.current.systemVersion), screen \(app.frame.size)")
    home = front.frame.minY
    shot("open")
    for s in [300, 1200, 4000] as [CGFloat] {
      drag("to the right", 0.25, 0.55, 200, 0, s)
      drag("to the right, a little down", 0.25, 0.45, 200, 50, s)
      drag("to the left", 0.8, 0.55, -200, 0, s)
      drag("up", 0.5, 0.8, 0, -170, s)
      drag("slanted up", 0.3, 0.8, 80, -160, s)
    }
    guard front.exists || openVan() else { return }
    for s in [300, 1200, 4000] as [CGFloat] { drag("down", 0.5, 0.45, 0, 150, s) }
    shot("after-drags")

    // A4: buttons, a dot, its bubble, two fingers.
    guard front.exists || openVan() else { return }
    scrollBy(-200)
    var was = picture()
    app.buttons["Left"].firstMatch.tap(); sleep(2)
    say("button Left: van \(picture() == was ? "DID NOT TURN" : "turned")")
    let dot = app.buttons["Damage 1"].firstMatch
    if dot.waitForExistence(timeout: 5) {
      dot.tap(); sleep(1)
      let more = has("All details")
      say("tap on a dot: bubble \(more.waitForExistence(timeout: 5) ? "opens" : "DOES NOT OPEN")")
      shot("bubble")
      if more.exists {
        let f = more.frame, y0 = front.frame.minY
        pt(f.midX + 120, f.midY).press(forDuration: 0, thenDragTo: pt(f.midX + 120, f.midY - 120), withVelocity: 600, thenHoldForDuration: 0.2); sleep(1)
        say("a finger on the bubble, up: page moved \(Int(front.frame.minY - y0)) pt (it should)")
        scrollBy(-200)
        if dot.exists { dot.tap(); sleep(1) }
      }
    } else { say("no dot Damage 1 to be seen") }
    app.buttons["Left"].firstMatch.tap(); sleep(2)
    was = picture()
    var y0 = front.frame.minY
    let web = app.webViews.firstMatch
    if web.exists { web.pinch(withScale: 2, velocity: 2); sleep(2); say("two fingers apart: van \(picture() == was ? "DID NOT CHANGE" : "zoomed"), page moved \(Int(front.frame.minY - y0)) pt"); shot("zoomed") } else { say("no web view to pinch") }
    say("3D model on: \(has("Loading the 3D model").exists ? "no" : "yes")")
    drag("up while zoomed in", 0.5, 0.8, 0, -170, 1200)

    // A3: outside the model all is as before.
    guard front.exists || openVan() else { return }
    scrollBy(-200)
    y0 = front.frame.minY
    let below = min(model().maxY + 130, app.frame.height - 170)
    pt(200, below).press(forDuration: 0, thenDragTo: pt(200, below - 150), withVelocity: 800, thenHoldForDuration: 0.2); sleep(1)
    say("below the model, up: page moved \(Int(front.frame.minY - y0)) pt (it should)")
    scrollBy(-250)
    pt(120, below).press(forDuration: 0, thenDragTo: pt(380, below), withVelocity: 1200, thenHoldForDuration: 0); sleep(2)
    say("below the model, to the right: \(front.exists ? "stays" : "goes back") (as before: goes back)")
    guard front.exists || openVan() else { return }
    let m = model()
    pt(1, m.midY).press(forDuration: 0, thenDragTo: pt(320, m.midY), withVelocity: 1200, thenHoldForDuration: 0); sleep(2)
    say("from the very edge beside the model: \(front.exists ? "stays" : "goes back") (as before: goes back)")
    say("done")
  }
}
