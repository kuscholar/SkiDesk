import SwiftUI
import OtoniCore

/// A single video surface with mutually exclusive direct and indirect input.
struct FullscreenView: View {
    @ObservedObject var connection: HostConnection
    @ObservedObject var audio: SessionAudio
    @Binding var pointer: RemotePointer
    @Binding var trackpad: Bool
    @Binding var flatKeyboard: Bool
    var exitOnPortrait = false
    @AppStorage("preferLaptopKeyboard") private var preferLaptopKeyboard = true
    @State private var availableSize = CGSize.zero
    private var flatHeight: CGFloat? { FlatKeyboard.height(in: availableSize) }
    private var split: CGRect? {
        if let division { return division }
        guard flatKeyboard, !typing, let flatHeight else { return nil }
        return CGRect(x: 0, y: availableSize.height - flatHeight, width: availableSize.width, height: 0)
    }
    @State private var division: CGRect?
    @Environment(\.openURL) private var openURL
    @Environment(\.dismiss) private var dismiss
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("pointerSpeed") private var pointerSpeed = 1.0
    @AppStorage("laptopLayout") private var layout = LaptopLayout.right
    @State private var gestureBridge = DesktopGestureBridge()
    @State private var zoomRequest = 0
    @State private var zoomed = false
    @State private var padOnly = false
    @AppStorage("swipeTyping") private var swipeTyping = true
    private var deckPad: Bool { split != nil && (padOnly || layout.hasPad) }
    private var padEnabled: Bool { canType && (trackpad || deckPad) && !typing }
    @State private var precision = false
    @AppStorage("followMacField") private var followField = false
    @State private var playbackError: String?
    private var toolsAvailable: Bool { connection.hostInfo?.supportsDesktopTools == true }
    private var wide: Bool { availableSize.width >= 575 }
    private var dockHeight: CGFloat { 0 }
    private var watchingField: Bool {
        toolsAvailable && canType && followField && (zoomed || typing || (split != nil && !padOnly))
    }
    @State private var collapsed = false
    @State private var typing = false
    @State private var pasteMessage: String?

    private var canType: Bool {
        enabled && !connection.switchingDisplay && connection.hostInfo?.permissions.accessibility != false
    }

    private var preview: Bool { connection.host.id == "preview" }
    private var working: Bool { connection.skydive?.isWorking == true }
    private var enabled: Bool {
        scenePhase == .active && !working && (preview || connection.phase == .streaming)
    }

    private var aspect: Double {
        if let size = connection.relayedVideoSize ?? connection.glanceImage?.size,
           size.width > 0, size.height > 0 { return Double(size.width / size.height) }
        if let display = connection.hostInfo?.displays.first(where: { display in
            connection.selectedDisplay.map { $0 == display.id } ?? display.isMain
        }), display.heightPoints > 0 {
            return Double(display.widthPoints) / Double(display.heightPoints)
        }
        return 1.6
    }

    var body: some View {
        ZStack(alignment: .top) {
            Color.black.ignoresSafeArea()
            ZStack {
                RemoteScreenView(track: connection.videoTrack, image: connection.glanceImage,
                                 sink: connection.media == .relayed ? connection.videoSink : nil,
                                 sinkSize: connection.relayedVideoSize, interactive: enabled && (!trackpad || deckPad) && !typing && !pointer.dragging,
                                 pointer: trackpad || deckPad ? pointer : nil,
                                 fill: fill && split == nil, gestures: gestureBridge, onDesktopGesture: desktopGesture,
                                 zoomRequest: zoomRequest, zoomTarget: pointer,
                                 zoomChanged: { zoomed = $0 }, send: directInput)
                if preview {
                    FakeDesktop().aspectRatio(1.6, contentMode: .fit).allowsHitTesting(false)
                }
                if trackpad && !deckPad && padEnabled { pad }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .clipped()
            .ignoresSafeArea(split == nil ? .all : [], edges: .all)
            .frame(height: split.map { max(0, $0.minY - 4) })

            VStack(spacing: 0) {
                if let division = split {
                    laptopDeck
                        .padding(.top, division.maxY + 4)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                } else {
                    Spacer(minLength: 0)
                    if typing {
                        typingBar
                    } else {
                        dock
                    }
                }
            }
        }
        .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
        .animation(reduceMotion ? nil : .snappy(duration: 0.25), value: flatKeyboard)
        .onChange(of: canType) { _, allowed in if !allowed { dockControl = false } }
        .onGeometryChange(for: CGSize.self) { $0.size } action: { size in
            availableSize = size
        }
        .onChange(of: split != nil) { _, _ in releaseDrag() }
        .onGeometryChange(for: CGRect?.self) { $0.laptopDivision } action: { fold in
            let wasFolded = division != nil
            division = fold
            guard wasFolded != (fold != nil) else { return }
            releaseDrag()
            typing = false
            if wasFolded { flatKeyboard = false }
        }
        .statusBarHidden()
        .persistentSystemOverlays(.hidden)
        .overlay(alignment: .top) { if split == nil && !typing { statusBar } }
        .task(id: enabled && toolsAvailable && !preview && !settingsOpen) {
            while enabled && toolsAvailable && !preview && !settingsOpen && !Task.isCancelled {
                connection.desktop(.contextRequest)
                try? await Task.sleep(for: .milliseconds(1400))
            }
        }
        .onChange(of: canType) { _, allowed in
            if !allowed { typing = false }
        }
        .onChange(of: layout) { _, _ in releaseDrag() }
        .onChange(of: padOnly) { _, _ in
            releaseDrag()
            Haptics.tap(.light)
        }
        .onChange(of: padEnabled) { _, active in if !active { releaseDrag() } }
        .onChange(of: trackpad) { _, _ in
            releaseDrag()
            Haptics.tap(.light)
        }
        .onChange(of: enabled) { _, active in if !active { releaseDrag() } }
        .task(id: watchingField) {
            guard watchingField else { return }
            while !Task.isCancelled {
                connection.desktop(.focusRequest)
                try? await Task.sleep(for: .milliseconds(450))
            }
        }
        .onChange(of: connection.focusPoint) { _, point in
            if let point, watchingField, !pointer.dragging { gestureBridge.screen?.follow(point) }
        }
        .onChange(of: connection.speakers) { _, active in
            if !active { stopPlayback() }
        }
        .onChange(of: scenePhase, initial: true) { _, phase in
            if !preview { audio.sync(connection, active: phase == .active) }
            if phase != .active { muteDesktop() }
        }
        .onDisappear { releaseDrag(); muteDesktop() }
        .onChange(of: verticalSizeClass) { _, c in
            releaseDrag()
            if c == .regular, split == nil, exitOnPortrait { dismiss() }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIDevice.orientationDidChangeNotification)) { _ in
            if exitOnPortrait, split == nil, UIDevice.current.orientation == .portrait { dismiss() }
        }
        .onChange(of: connection.phase) { _, p in if p != .streaming && !preview { dismiss() } }
    }

    private var laptopDeck: some View {
        VStack(spacing: 6) {
            HStack(spacing: 10) {
                tool("xmark", "退出全屏") { dismiss() }
                if division == nil {
                    tool("chevron.down", "Hide lower panel") {
                        releaseDrag()
                        flatKeyboard = false
                    }
                }
                ViewThatFits(in: .horizontal) {
                    Picker("Lower panel", selection: $padOnly) {
                        Text("Keyboard").tag(false)
                        Text("滑动鼠标").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .frame(width: 194)
                    tool(padOnly ? "keyboard" : "cursorarrow.motionlines",
                         padOnly ? "Show Mac keyboard" : "Show large trackpad") { padOnly.toggle() }
                }
                Menu {
                    desktopOptions
                    pasteButton
                    Toggle("Swipe typing", isOn: $swipeTyping)
                    Picker("Keyboard layout", selection: $layout) {
                        ForEach(LaptopLayout.allCases, id: \.self) { option in
                            Text(option.rawValue).tag(option)
                        }
                    }
                    if !deckPad {
                        Picker("Upper screen", selection: $trackpad) {
                            Text("直接点按").tag(false)
                            Text("滑动鼠标").tag(true)
                        }
                    }
                    if division == nil {
                        Button {
                            releaseDrag()
                            typing = true
                        } label: {
                            Label("Use iPhone keyboard", systemImage: "iphone")
                        }
                        .disabled(!canType)
                    }
                } label: {
                    Image(systemName: "slider.horizontal.3")
                        .frame(width: 44, height: 44)
                        .background(.thinMaterial, in: Circle())
                }
                .accessibilityLabel("Keyboard layout and controls")
                .accessibilityValue(layout.rawValue)
                .tint(.white)
                zoomTool
                if trackpad || deckPad {
                    tool("scope", "Precision mode", active: precision) { precision.toggle() }
                }
                Spacer(minLength: 0)
                if working { StopButton(connection: connection, compact: true) }
                if connection.voice?.available == true {
                    tool(audio.expanded ? "mic.fill" : "mic", audio.expanded ? "Mute" : "Talk",
                         active: audio.expanded) { audio.toggle() }
                }
            }
            if padOnly {
                deckTrackpad(large: true)
                FullscreenKeys(active: canType, openKeyboard: { padOnly = false }, send: sendKey)
            } else {
                GeometryReader { proxy in
                    HStack(spacing: 8) {
                        if layout == .left { deckTrackpad(large: false).frame(width: proxy.size.width * 0.23) }
                        LaptopKeyboard(layout: layout, active: canType, send: sendKey, pointer: pointer)
                            .id(layout)
                        if layout == .right { deckTrackpad(large: false).frame(width: proxy.size.width * 0.23) }
                    }
                    .frame(width: proxy.size.width, height: proxy.size.height)
                }
            }
        }
        .environment(\.colorScheme, .dark)
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Color(white: 0.075))
    }

    private func deckTrackpad(large: Bool) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: 16)
                .fill(pointer.dragging ? Palette.sageDeep : Color.white.opacity(0.10))
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(.white.opacity(0.22)))
            VStack(spacing: 6) {
                Image(systemName: "cursorarrow.motionlines").font(.title2)
                if large {
                    Text(pointer.dragging ? "Lift to drop" : "Tap to click · Hold to drag")
                        .font(.subheadline.weight(.medium))
                    Text("Two fingers to scroll or right-click").font(.footnote)
                }
            }
            .foregroundStyle(.white.opacity(0.65))
            .allowsHitTesting(false)
            if padEnabled { pad }
        }
    }

    private var zoomTool: some View {
        tool(zoomed ? "minus.magnifyingglass" : "plus.magnifyingglass",
             zoomed ? "Fit desktop" : "Zoom at pointer", active: zoomed) {
            zoomRequest &+= 1
        }
    }

    private func sendKey(_ event: InputEvent) {
        guard canType, !preview else { return }
        connection.send(event)
    }

    @AppStorage("fullscreenDockKeys") private var dockKeys = "escape,tab,enter"
    @AppStorage("fullscreenFill") private var fill = false
    @State private var settingsOpen = false
    @State private var showingKeys = false
    @State private var dockControl = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private func openKeyboard() {
        guard canType else { return }
        releaseDrag()
        dockControl = false
        if division != nil { padOnly = false }
        else { flatKeyboard = false; typing = true }
    }

    private func desktopGesture(_ gesture: DesktopGesture) {
        guard canType, !pointer.dragging else { return }
        if let shortcut = gesture.shortcut { sendKey(shortcut) }
        else { openKeyboard() }
        Haptics.tap(.light)
    }

    private func stopPlayback() {
        connection.playSamples = nil
        DesktopPlayer.shared.stop(keepingVoice: audio.expanded)
    }

    private func muteDesktop() {
        if connection.speakers { connection.desktop(.speakers(false)) }
        stopPlayback()
    }

    private func toggleSound() {
        if connection.speakers { muteDesktop(); return }
        playbackError = nil
        connection.playSamples = { [weak connection] samples in
            do { try DesktopPlayer.shared.play(samples) }
            catch {
                connection?.desktop(.speakers(false))
                playbackError = "Could not play Mac audio."
            }
        }
        connection.desktop(.speakers(true))
    }

    @ViewBuilder private var desktopOptions: some View {
        if toolsAvailable {
            Button(connection.speakers ? "关闭 Mac 声音" : "播放 Mac 声音", systemImage: "speaker.wave.2", action: toggleSound)
            Toggle("跟随输入框", isOn: $followField)
            if let size = DesktopMessage.displaySize(CGSize(width: availableSize.width,
                    height: split.map { $0.minY - 4 } ?? (availableSize.height - dockHeight))) {
                Button("创建 Duo 扩展屏", systemImage: "display.2") {
                    fill = false
                    connection.desktop(.extend(width: Int(size.width), height: Int(size.height)))
                }.disabled(connection.switchingDisplay)
            }
        }
    }

    private func island<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        HStack(spacing: 0, content: content)
            .padding(3)
            .glassEffect(.regular.tint(.black.opacity(0.32)), in: .capsule)
            .shadow(color: .black.opacity(0.18), radius: 7, y: 3)
    }

    private var voiceCaption: String? {
        if working { return "Skydive 正在执行" }
        guard audio.expanded else { return nil }
        return connection.skydive?.isListening == true ? "Skydive 正在聆听" : "正在连接 Skydive…"
    }

    private func toggleVoice() {
        pasteMessage = nil
        if audio.expanded { audio.toggle(); return }
        guard connection.voice?.available == true else {
            pasteMessage = connection.voice?.message ?? "Mac 虚拟麦克风尚未就绪"
            return
        }
        releaseDrag()
        audio.toggle()
    }

    private var statusBar: some View {
        VStack(spacing: 5) {
            island {
                if collapsed && !audio.expanded {
                    dockButton("chevron.down", "显示控制栏") { collapsed = false }
                } else {
                    Circle().fill(Palette.mint).frame(width: 7, height: 7).padding(.leading, 14)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(connection.activeApp.isEmpty ? connection.host.name : connection.activeApp).font(.subheadline.bold())
                        Text(voiceCaption ?? connection.statusText).font(.caption2).foregroundStyle(.secondary)
                    }.lineLimit(1).padding(.horizontal, 10)
                    Spacer(minLength: 0)
                    dockButton(audio.expanded ? "mic.fill" : "mic", audio.expanded ? "结束 Skydive 语音" : "Skydive 语音", active: audio.expanded, action: toggleVoice)
                    if !audio.expanded { dockButton("eye.slash", "隐藏控制栏") { collapsed = true } }
                    dockButton("xmark", "退出全屏") { dismiss() }
                }
            }.frame(maxWidth: collapsed && !audio.expanded ? 50 : 450)
            if !collapsed, let error = pasteMessage ?? playbackError ?? connection.desktopError ?? audio.voiceError ?? connection.voice?.message ?? connection.notice {
                Text(error).font(.caption).padding(8).background(.regularMaterial, in: Capsule())
                    .onTapGesture { pasteMessage = nil; connection.dismissNotice() }
            }
        }.foregroundStyle(.white).environment(\.colorScheme, .dark).padding(.horizontal, 12).padding(.top, 4)
    }

    private var pasteButton: some View {
        PasteButton(payloadType: String.self) { values in
            guard let value = values.first, !value.isEmpty, canType else { return }
            guard value.utf16.count <= 16000 else { pasteMessage = "请分段粘贴"; return }
            pasteMessage = nil
            sendKey(.text(value, method: .paste, submit: false))
        }.tint(Palette.mint).disabled(!canType)
    }

    private var typingBar: some View {
        island {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 0) {
                    ForEach(DockShortcuts.keys(dockKeys), id: \.self) { key in
                        Button(key.title) { sendShortcut(key) }.frame(minWidth: 44, minHeight: 44)
                    }
                }
            }
            pasteButton
            dockButton("keyboard.chevron.compact.down", "收起键盘") { typing = false }
        }
        .background(LiveMacInput(send: sendKey, close: { typing = false }).frame(width: 1, height: 1))
        .frame(maxWidth: 620).foregroundStyle(.white).environment(\.colorScheme, .dark)
        .padding(6)
    }

    private var dock: some View {
        Group {
            if !collapsed {
                island {
                    dockButton("keyboard", "键盘", action: openKeyboard).disabled(!canType)
                    dockButton("slider.horizontal.3", "遥控设置") {
                        releaseDrag()
                        settingsOpen = true
                    }
                }
            }
        }
        .buttonStyle(.plain)
        .foregroundStyle(.white)
        .padding(.bottom, 8)
        .environment(\.colorScheme, .dark)
        .sheet(isPresented: $settingsOpen) {
            NavigationStack {
                List { settingsRows }
                    .navigationTitle("遥控设置")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { Button("完成") { settingsOpen = false } }
                    .navigationDestination(isPresented: $showingKeys) { shortcutList }
            }
            .presentationDetents([.large])
        }
    }

    private var shortcutList: some View {
        List {
            Section("轻点添加或移除") {
                ForEach(RemoteKey.allCases, id: \.self) { key in
                    Button {
                        dockKeys = DockShortcuts.toggle(key, in: dockKeys)
                    } label: {
                        HStack {
                            Text(key.title).monospaced().frame(width: 68)
                            Text(key.accessibleTitle)
                            Spacer()
                            if DockShortcuts.keys(dockKeys).contains(key) { Image(systemName: "checkmark") }
                        }
                    }
                }
            }
            Button("恢复默认快捷键") { dockKeys = "escape,tab,enter" }
        }
        .navigationTitle("自定义快捷键")
    }

    private func dockButton(_ icon: String, _ label: String, active: Bool = false,
                            action: @escaping () -> Void) -> some View {
        Button {
            Haptics.tap(.light)
            action()
        } label: {
            Image(systemName: icon)
                .foregroundStyle(active ? Color.black : .white)
                .frame(width: 44, height: 44)
                .background(active ? Palette.mint : Color.clear, in: Circle())
                .contentShape(Circle())
        }
        .accessibilityLabel(Text(label))
    }

    private func sendShortcut(_ item: RemoteKey) {
        guard canType else { return }
        if dockControl, case .key(let key, let mods) = item.event, mods.isEmpty {
            sendKey(.key(key: key, modifiers: [.control]))
        } else { sendKey(item.event) }
        dockControl = false
        Haptics.tap(.light)
    }

    @ViewBuilder private var settingsRows: some View {
        Section("Skydive") {
            Button("打开 Skydive", systemImage: "sparkles") {
                settingsOpen = false
                connection.send(.skydive(.open))
            }
            Button(audio.expanded ? "结束语音" : "开始语音", systemImage: "mic") {
                settingsOpen = false
                toggleVoice()
            }
            if working { Button("停止任务") { connection.send(.action(.stopAgent)) } }
        }
        Section("鼠标和画面") {
            Picker("鼠标控制", selection: $trackpad) {
                Text("直接点按").tag(false)
                Text("滑动鼠标").tag(true)
            }
            Toggle("精细移动", isOn: $precision)
            Menu("鼠标速度") {
                ForEach([0.5, 1.0, 1.5, 2.0], id: \.self) { speed in
                    Button("\(speed, specifier: "%.1f")×") { pointerSpeed = speed }
                }
            }
            Button(zoomed ? "适应屏幕" : "放大画面", systemImage: "magnifyingglass") { settingsOpen = false; zoomRequest &+= 1 }
            Toggle("填满屏幕", isOn: $fill)
            if toolsAvailable {
                Button(connection.windowOnly ? "回到桌面" : "单窗口", systemImage: "macwindow") {
                    releaseDrag()
                    settingsOpen = false
                    connection.toggleWindow()
                }.disabled(connection.switchingDisplay)
            }
            desktopOptions
            if flatHeight != nil {
                Button("展开 Mac 键盘", systemImage: "keyboard") { settingsOpen = false; padOnly = false; flatKeyboard = true }
            }
            if let info = connection.hostInfo, info.supportsDisplaySelection == true, info.displays.count > 1 {
                Menu("显示器", systemImage: "display") {
                    ForEach(info.displays) { display in
                        Button(display.name) { connection.selectDisplay(display) }
                    }
                }
            }
        }
        Section {
                Button("上一个桌面", systemImage: "arrow.left") { desktopGesture(.previous) }
                Button("下一个桌面", systemImage: "arrow.right") { desktopGesture(.next) }
                Toggle("下一键带 Control", isOn: $dockControl)
                Menu("更多按键", systemImage: "keyboard") {
                    Button("Shift + Tab") { sendKey(.key(key: .named(.tab), modifiers: [.shift])) }
                    Button("Shift + Enter") { sendKey(.key(key: .named(.return), modifiers: [.shift])) }
                    ForEach(RemoteKey.allCases, id: \.self) { key in
                        Button(key.accessibleTitle) { sendShortcut(key) }
                    }
                }
            }.disabled(!canType)
        Section {
            Button("自定义快捷键", systemImage: "slider.horizontal.3") { showingKeys = true }
            Button("隐藏控制栏", systemImage: "chevron.down") { settingsOpen = false; collapsed = true }
            Button("退出全屏", systemImage: "xmark") { settingsOpen = false; dismiss() }
        }
    }

    private func tool(_ icon: String, _ label: String, active: Bool = false,
                      action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(active ? Color.white : Palette.sageDeep)
                .frame(width: 44, height: 44)
                .background(active ? Palette.sageDeep : Color.white.opacity(0.9), in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(label))
    }

    private var pad: some View {
        TrackpadSurface(move: { delta, width in
            guard padEnabled else { return }
            let speed = precision ? 0.25 : pointerSpeed
            let movement = pointer.move(dx: Double(delta.x) * speed, dy: Double(delta.y) * speed,
                                        width: Double(min(width, 400)), aspect: aspect)
            send(movement)
        }, scroll: { delta, began in
            if began { send(pointer.position) }
            send(.scroll(dx: Double(delta.x) * 2, dy: Double(delta.y) * 2))
        }, click: { button in
            pointer.click(button).forEach(send)
            Haptics.tap(.light)
        }, drag: { down in
            guard down else { releaseDrag(); return }
            guard padEnabled else { return }
            pointer.setDragging(true).forEach(send)
            Haptics.tap(.medium)
        }, desktopGesture: desktopGesture, pinch: { factor in
            gestureBridge.screen?.pinch(factor)
        })
        .accessibilityLabel("Mac trackpad")
        .accessibilityHint("Slide to move, tap to click, hold to drag. Use two fingers to scroll or right-click.")
    }

    private func directInput(_ event: InputEvent) {
        // UIKit may cancel a press while SwiftUI is changing modes.
        if case .pointerButton(_, false, _, _) = event {
            if !preview { connection.send(event) }
            return
        }
        guard enabled, !trackpad || deckPad else { return }
        if case .pointerMove(let x, let y) = event { pointer.place(x: x, y: y) }
        if !preview { connection.send(event) }
    }

    private func send(_ event: InputEvent) {
        if padEnabled && !preview { connection.send(event) }
    }

    private func releaseDrag() {
        let events = pointer.setDragging(false)
        if !preview { events.forEach { connection.send($0) } }
    }
}

// Active horizontal divisions are supplied only while the inner display is folded.
// Use the local frame so safe-area insets and an off-center hinge are respected.
extension GeometryProxy {
    var laptopDivision: CGRect? {
        #if compiler(>=6.4)
        if #available(iOS 27.1, *) {
            return reservedRegions(kind: .division).first { region in
                let rect = region.frame
                return region.isActive && rect.width > rect.height &&
                    rect.width >= size.width * 0.5 && rect.minY > 0 && rect.maxY < size.height
            }?.frame
        }
        #endif
        return nil
    }
}

// A non-modal first responder keeps the video in place while iOS handles IME composition.
private struct LiveMacInput: UIViewRepresentable {
    let send: (InputEvent) -> Void
    let close: () -> Void

    final class Field: UITextView, UITextViewDelegate {
        var emit: ((InputEvent) -> Void)?
        var dismissInput: (() -> Void)?
        override func didMoveToWindow() {
            super.didMoveToWindow()
            if window != nil { DispatchQueue.main.async { [weak self] in
                guard let self, window != nil else { return }
                becomeFirstResponder()
            }}
        }
        override func deleteBackward() {
            if markedTextRange == nil && !hasText {
                emit?(.key(key: .named(.delete), modifiers: []))
            } else { super.deleteBackward() }
        }
        func textViewDidChange(_ textView: UITextView) {
            guard markedTextRange == nil, let value = text, !value.isEmpty else { return }
            text = ""
            if value == "\n" { emit?(.key(key: .named(.return), modifiers: [])) }
            else { emit?(.text(value, method: .type, submit: false)) }
        }
        func textViewDidEndEditing(_ textView: UITextView) { dismissInput?() }
    }
    func makeUIView(context: Context) -> Field {
        let field = Field()
        field.delegate = field
        field.autocapitalizationType = .none
        field.autocorrectionType = .no
        field.smartQuotesType = .no
        field.smartDashesType = .no
        field.spellCheckingType = .no
        field.backgroundColor = .clear
        field.tintColor = .clear
        field.textColor = .clear
        return field
    }
    func updateUIView(_ field: Field, context: Context) {
        field.emit = send
        field.dismissInput = close
    }
    static func dismantleUIView(_ field: Field, coordinator: ()) {
        field.delegate = nil
        field.resignFirstResponder()
    }
}
