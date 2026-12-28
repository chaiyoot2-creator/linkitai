# Likit AI — Local-First Bilingual (TH↔EN) Writing Assistant

โครงสร้าง Monorepo สำหรับ **Phase 1: Chrome Extension MVP (`@likit/extension`)** พร้อมแกนประมวลผลกลาง **`@likit/core`** ที่ออกแบบให้ **Desktop Application (`apps/desktop`, Phase 3)** นำกลับมาใช้ซ้ำได้ 100%

> **หมายเหตุสำคัญ:** ไฟล์ `GrammarlyOnlineSetup.cRnAl546bWvbr8zQS1Se.loc-en-US.exe` ในโฟลเดอร์นี้เป็นไฟล์อ้างอิงจากการวิเคราะห์ก่อนหน้า ไม่ถูกใช้งาน ไม่ถูกแก้ไข และถูกยกเว้นใน `.gitignore` (`*.exe`)

## สถาปัตยกรรม (Architecture)

```text
F:\Projects\Grammarly clone\
├── packages/core/          # @likit/core — เอนจินกลาง (Zero runtime deps)
│   └── src/
│       ├── offsets.ts      # Thai/EN detection, Intl.Segmenter grapheme/word bounds, substring anchor
│       ├── privacy.ts      # Client-side PII Masking (Thai ID mod-11, Luhn Card, Email, Phone, API Keys)
│       ├── cache.ts        # Synchronous FNV-1a dual-lane hash + Sentence LRU Cache
│       ├── local-rules/    # Stage 0 Offline (<10ms): TH spelling, คะ/ค่ะ register, ราชบัณฑิตฯ loanwords, เเ->แ, ๆ spacing, EN typos, TH↔EN spacing
│       └── providers/      # Stage 2 BYOK AI: Gemini, OpenAI, OpenRouter, Ollama (Local)
├── apps/extension/         # @likit/extension — Chrome Manifest V3
│   ├── public/             # manifest.json + PNG icons (16/32/48/128)
│   └── src/
│       ├── background/     # Service Worker (LRU cache + API calls; API keys never sent to content scripts)
│       ├── content/        # TextArea Mirror-Div + ContentEditable Range Adapters + Isolated Shadow DOM Overlay
│       ├── popup/          # Quick check scratchpad + Mode/Language/Tone toggles
│       └── options/        # BYOK provider setup, connection test, live PII Shield preview, Dictionary & Blocklist
├── apps/desktop/           # Phase 3 Blueprint (Tauri v2 + Windows UIA / macOS AXUIElement)
└── tests/e2e-fixture.html  # หน้าเว็บทดสอบครบทุกกรณี (<textarea>, contenteditable, password, opt-out)
```

## จุดเด่นที่ตอบโจทย์จากรายงานวิเคราะห์ Grammarly

1. **Thai + Bilingual TH↔EN Native:** ตรวจคำผิดไทย, **คะ/ค่ะ/คับ** ตามระดับภาษา, **คำทับศัพท์ราชบัณฑิตฯ** (`อัพเดท`→`อัปเดต`, `อีเมล์`→`อีเมล`), บั๊ก **สระ เ+เ → แ**, วรรณยุกต์ซ้ำ, เว้นวรรค **ไม้ยมก (`ๆ`)**, ข้อผิดพลาดอังกฤษ และช่องว่างระหว่างไทย–อังกฤษ
2. **Local-First & Cost Control:** Stage 0 ทำงานออฟไลน์ในเครื่อง `<10 ms` ฟรี 100% + **Sentence LRU Cache** ก่อนเรียก LLM
3. **Privacy-First (PII Shield):** ค่าเริ่มต้นเปิด **Client-Side PII Masking** ปกปิดอีเมล, เบอร์โทรไทย, บัตรเครดิต (ตรวจ Luhn), เลขบัตรประชาชนไทย 13 หลัก (ตรวจ mod-11) และ API Key ก่อนส่งออก พร้อมคืนค่าต้นฉบับอัตโนมัติ
4. **BYOK เต็มรูปแบบ:** รองรับ **Google Gemini** (`gemini-2.5-flash-lite`), **OpenAI** (`gpt-4.1-mini`), **OpenRouter**, และ **Ollama Local** (ฟรี ไม่ต้องต่ออินเทอร์เน็ต) โดยเก็บ API Key เฉพาะใน `chrome.storage.local` ฝั่ง Service Worker

## คำสั่งสำหรับพัฒนาและทดสอบ

```powershell
pnpm install       # ติดตั้ง dependencies และเชื่อม workspace
pnpm typecheck     # ตรวจ TypeScript strict ทั้งหมด
pnpm test          # รัน Unit + DOM Adapter Tests (Vitest)
pnpm build         # Build @likit/core และ @likit/extension -> apps/extension/dist
```

## วิธีติดตั้งลง Google Chrome (Load Unpacked)

1. รัน `pnpm build` ให้เสร็จสมบูรณ์ (ได้โฟลเดอร์ `apps/extension/dist`)
2. เปิด Chrome ไปที่ `chrome://extensions`
3. เปิดสวิตช์ **Developer mode** มุมขวาบน
4. กด **Load unpacked** และเลือกโฟลเดอร์:
   `F:\Projects\Grammarly clone\apps\extension\dist`
5. *(แนะนำสำหรับทดสอบไฟล์ Local)* กด **Details** ของ Likit AI แล้วเปิด **Allow access to file URLs** จากนั้นเปิดไฟล์ `tests/e2e-fixture.html` เพื่อลองคลิกแก้ไขข้อความได้ทันที
6. คลิกไอคอน **Likit AI** → **ตั้งค่า BYOK / อัปเดต** เพื่อใส่ API Key ของ Gemini / OpenAI / OpenRouter หรือเลือก **Ollama (Local)** แล้วกด **ทดสอบการเชื่อมต่อ** และ **บันทึก & เปิด Hybrid AI**

## ติดตั้งบนเครื่องอื่น & อัปเดตอัตโนมัติจาก GitHub (`chaiyoot2-creator/linkitai`)

### Windows (PowerShell บรรทัดเดียว — ติดตั้งหรืออัปเดตทันที)
```powershell
irm https://raw.githubusercontent.com/chaiyoot2-creator/linkitai/main/scripts/install-windows.ps1 | iex
```

### Windows พร้อมเปิด Auto-Update รายวันอัตโนมัติ (Scheduled Task `LikitAI-AutoUpdate`)
```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/chaiyoot2-creator/linkitai/main/scripts/install-windows.ps1))) -EnableAutoUpdate
```
- ไฟล์จะถูกติดตั้ง/อัปเดตที่ `%LOCALAPPDATA%\LikitAI\extension`
- เมื่ออัปเดตแล้ว กดปุ่ม **Reload** ที่ `chrome://extensions` **API Key และการตั้งค่าทั้งหมดจะอยู่ครบไม่หาย**

### macOS / Linux
```bash
curl -fsSL https://raw.githubusercontent.com/chaiyoot2-creator/linkitai/main/scripts/install-unix.sh | bash
```
- ไฟล์จะถูกติดตั้ง/อัปเดตที่ `~/.likit-ai/extension`

### ติดตั้งแบบ Manual
ดาวน์โหลดไฟล์ `likit-ai-extension-vX.Y.Z.zip` จาก [GitHub Releases](https://github.com/chaiyoot2-creator/linkitai/releases) แตกไฟล์แล้วเลือก **Load unpacked** ใน `chrome://extensions`

### วิธีออกเวอร์ชันใหม่ให้เครื่องอื่นได้รับอัปเดตอัตโนมัติ
ตัวส่วนขยายจะเช็ก `releases/latest` อัตโนมัติทุก **6 ชั่วโมง** และแสดงแถบแจ้งเตือนเมื่อมีเวอร์ชันใหม่ เพียงแค่ติด Tag และ Push:
```powershell
git tag v0.1.1
git push origin main --tags
```
GitHub Actions (`.github/workflows/release.yml`) จะรัน `typecheck` + `test` + `build` อัปเดต `manifest.json` แพ็ก `.zip` + `SHA256SUMS.txt` และเผยแพร่ขึ้น Releases ให้ทันที

> หมายเหตุ: สำหรับการอัปเดตแบบเงียบ 100% โดยไม่ต้องกด Reload เองใน Chrome (เพราะข้อจำกัดความปลอดภัยของ Chrome กับ Unpacked Extension) สามารถนำไฟล์ `.zip` เดียวกันนี้อัปโหลดเป็น **Unlisted** บน Chrome Web Store ได้ในอนาคต
