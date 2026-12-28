# Likit AI Desktop Application (Phase 3 Blueprint)

> สถานะ: **Architectural Scaffold (Phase 3)** — ยังไม่เปิดใช้งาน `package.json` จนกว่า Phase 1 (`@likit/extension`) จะผ่านการทดสอบการใช้งานจริง

## สถาปัตยกรรมเป้าหมาย (Target Architecture)

แอป Desktop สำหรับ Windows และ macOS จะนำ **`@likit/core`** ไปใช้งานซ้ำโดยตรง 100% (Offline Local Rules, `Intl.Segmenter` Offset Normalization, Client-Side PII Masking, Sentence LRU Cache และ BYOK AI Providers) ผ่านโครงสร้าง **Hybrid Thin Native Shell**:

```text
apps/desktop/
├── src-tauri/                  # Tauri v2 Rust Shell (เล็ก, ใช้ RAM ต่ำกว่า Electron)
│   ├── windows/                # Windows UI Automation (UIA) + WS_EX_NOACTIVATE Overlay
│   └── macos/                  # AXUIElement + AXManualAccessibility (Electron/Chromium)
└── src/                        # Shared React UI (Import @likit/core directly)
```

## ข้อกำหนดสำคัญก่อนเริ่มพัฒนา Phase 3

1. **Windows**
   - ใช้ **Windows UI Automation** (`IUIAutomationTextPattern::GetBoundingRectangles`) พร้อมการแปลงพิกัด Mixed-DPI (Physical Pixels ↔ Logical DIPs)
   - Overlay ใช้ `WebView2` พร้อมแฟล็ก `WS_EX_NOACTIVATE` + `WS_EX_TOOLWINDOW` + `WS_EX_LAYERED` เพื่อไม่ให้แย่งโฟกัสแป้นพิมพ์
   - การลงนามโค้ดและอัปเดต: **Azure Trusted Signing** (Cloud HSM) + **Velopack** (หรือ MSIX/WiX สำหรับองค์กร)
   - หากใช้ Thin Micro-Bootstrapper (`~100 KB`, `asInvoker`, filename attribution + checksum) ให้บังคับ `WinVerifyTrust` และตรวจ Leaf Signer จาก `CMSG_SIGNER_INFO_PARAM` ก่อนรันทุกครั้ง
2. **macOS**
   - ใช้ **Accessibility API (`AXUIElement`)** ร่วมกับ `kAXBoundsForRangeParameterizedAttribute` และ `AXManualAccessibility = true`
   - การลงนามโค้ดและอัปเดต: **Apple Developer ID Application** + **Hardened Runtime** + **Apple Notarization** + **Sparkle (EdDSA)** โดยต้องรักษา Signature/Designated Requirement ให้คงที่มิฉะนั้นสิทธิ์ **TCC Accessibility** จะหลุดหลังอัปเดต
3. **ความปลอดภัยและข้ามแอป**
   - Blocklist อัตโนมัติสำหรับ Password Managers, Banking Apps และ Terminal
   - เรียก `maskPII()` จาก `@likit/core` ก่อนส่งข้อมูลออกสู่ผู้ให้บริการ BYOK ทุกครั้ง
