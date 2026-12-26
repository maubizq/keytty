# AGENT.md — Panduan Pengembangan `keytty`

Dokumen ini menjadi patokan utama bagi coding agent saat membaca, memangkas, maupun membangun fitur di repositori `keytty`.

---

## 1. Visi & Tujuan Proyek

`keytty` adalah fork dari **Condui** (`ssh-gui/`) yang difokuskan menjadi aplikasi desktop ringan **alternatif Termius + gabungan PuTTY & Pageant**.

### Fokus Utama
- **SSH Client & Multi-Tab Terminal** (`xterm.js` + `golang.org/x/crypto/ssh`, jump host / bastion, known-hosts TOFU).
- **Local Terminal** (ConPTY di Windows, PTY di Unix).
- **SFTP File Explorer & Remote Editor** (`pkg/sftp` + Monaco Editor).
- **SSH Tunnels** (local port forwarding).
- **Encrypted Local Vault & Multi-Factor Lock** (Argon2id + AES-GCM di `ssh-gui/vault.go`):
  - Dukungan unlock via **Master Password**, **PIN** (dengan proteksi percobaan/backoff), dan **Windows Hello** (kamera/wajah atau fingerprint jika perangkat mendukung).
  - Auto-lock (idle timeout, lock saat sleep/suspend, atau manual lock) yang langsung membersihkan `masterKey` dan key di memori agent.
- **Key Vault & Pageant-Style SSH Agent** *(target pengembangan)*:
  - In-memory SSH agent via `golang.org/x/crypto/ssh/agent` (`NewKeyring()`).
  - Named pipe Windows (`\\.\pipe\openssh-ssh-agent`) / Unix socket (`SSH_AUTH_SOCK`) dan kompatibilitas Pageant agar tool eksternal (`git`, `ssh`, WinSCP) dapat memakai key yang sedang ter-load.
  - Parser/importer `.ppk` (PuTTY Private Key v2/v3).
  - System tray agar agent tetap berjalan di background saat window utama ditutup.

### Ruang Lingkup Pemangkasan (Strip-Down)
Modul berikut **bukan** fokus `keytty` dan direncanakan untuk dilepas agar binary ringan dan kode bersih:
- Docker management (`app_docker*.go`, `app_container_runtime.go`, `backend/dockerinfo/`, `frontend/src/components/docker/`)
- Database explorer (`db_handlers.go`, `backend/dbmanager/`, submodule `backend/dbexplorer/`, `frontend/src/components/DbExplorer.jsx`)
- VirtualBox control (`app_vbox.go`, `backend/vboxinfo/`)
- Account & Sync Server berbayar (`app_account.go`, `backend/account/`, UI account kecuali `VaultUnlock.jsx`)
- *(Opsional sesuai kebutuhan)* RDP & VNC (`app_rdp*.go`, `app_vnc.go`, `backend/vnc/`, `third_party/gopher-rdp/`)

---

## 2. Struktur & Stack Kode

- **Desktop & Backend:** Wails v3 + Go 1.25 (`ssh-gui/main.go`, `ssh-gui/app.go`, `ssh-gui/app_*.go`)
- **Domain Packages:** `ssh-gui/backend/` (`models/`, `sessions/`, `storage/`, `sftp/`, `tunnels/`, `transfers/`, `osinfo/`, `systeminfo/`)
- **Database Lokal:** SQLite (`modernc.org/sqlite`) di `ssh-gui/backend/storage/`
- **Frontend:** React 18 + Vite (`ssh-gui/frontend/src/`) menggunakan `@xterm/xterm`, `@wailsio/runtime`, dan bindings Wails di `frontend/src/bindings/ssh-gui/app`

### Aturan Arsitektur & Keamanan
1. **Pemisahan Layer:** Logika bisnis/protokol diletakkan di `ssh-gui/backend/<domain>/`; file `ssh-gui/app_*.go` hanya sebagai adapter Wails service yang tipis.
2. **Credential Redaction:** Jangan pernah mengirim password, passphrase, atau private key plaintext ke frontend. Selalu redaksi data sebelum dikembalikan oleh method binding `App`.
3. **Vault & Memory Safety:** Kunci privat/password di SQLite wajib dienkripsi dengan `masterKey` vault. Saat vault dikunci, hapus seluruh kunci aktif dari memory SSH agent (`RemoveAll()`).
4. **Verifikasi Perubahan:** Setiap perubahan Go harus lolos `go test ./...` / `go build` di `ssh-gui/`, dan perubahan frontend harus lolos `npm run build` di `ssh-gui/frontend/`.

---

## 3. Skill & Standar Kualitas Wajib

Setiap agent yang bekerja di repositori ini **wajib** memuat dan mengikuti skill berikut:

### A. `antislop` — Mode: **DURING** (Aktif Sejak Awal)
- **Mode Proyek:** **`during`** (terapkan aturan selama perencanaan dan penulisan kode/UI, bukan audit di akhir).
- **Referensi:** `C:\Users\maubi\.gemini\config\skills\antislop\SKILL.md`
- Setiap keputusan visual, komponen, dan copy harus lulus **Purpose Test** (jelas fungsinya untuk hierarki, identitas, atau keterbacaan) dan **Craftsmanship Standard** (setiap elemen interaktif harus benar-benar bekerja).
- Jalankan **Delivery Gate** sebelum menganggap pekerjaan UI/kode selesai.

### B. `antislop-ui`
- **Referensi:** `C:\Users\maubi\.gemini\config\skills\antislop-ui\SKILL.md`
- **Larangan Default AI:** Hindari gradient biru-ungu/neon generik, glassmorphism di semua permukaan (maksimal 1–2 elemen jika memang ada alasan hierarki), shadow besar di semua kartu, glow berlebihan, serta bentuk pill seragam pada semua komponen.
- **Disiplin Palet:** Gunakan maksimal 2–3 warna inti (termasuk netral) + 1 warna aksen yang terarah.
- **Anti-Sterile:** Jangan hanya menghapus elemen hingga hampa; pertahankan identitas visual alat developer/infrastruktur yang tegas dan hidup.

### C. `antislop-code`
- **Referensi:** `C:\Users\maubi\.gemini\config\skills\antislop-code\SKILL.md`
- **Aturan Komentar:**
  - **Dilarang:** separator dekoratif (`// ========`), label ALL CAPS, komentar yang mengulang kode (`// Initialize variable`), narasi `// Step 1:`, placeholder `// TODO: improve`, atau emoji dekoratif (`// 🚀`, `// ✅`).
  - **Wajib Dijaga:** komentar singkat (1–2 baris) yang menjelaskan *mengapa* — meliputi aturan protokol SSH/Pageant, keputusan keamanan/enkripsi, concurrency/locking, dan workaround platform (Windows vs Unix).
  - **Scope Guardrail:** saat merapikan komentar, jangan mengubah logika atau perilaku kode.

### D. `taste-ui`
- **Referensi:** `C:\Users\maubi\.gemini\config\skills\taste-ui\SKILL.md`
- Sebelum menulis atau mengubah kode UI, tuliskan **Design Read** (1 baris) dan konfigurasi **Three Dials** sesuai konteks aplikasi desktop SSH/Key Manager:
  - `DESIGN_VARIANCE` (1–10)
  - `MOTION_INTENSITY` (1–10)
  - `VISUAL_DENSITY` (1–10)
- **Arahan Visual:**
  - Hindari font default generik atau layout kartu seragam 3 kolom yang kaku.
  - Kunci **satu** warna aksen yang konsisten.
  - Untuk aplikasi workspace terminal & key manager, prioritaskan keterbacaan monospace, hierarki panel yang jelas, dan kepadatan informasi yang fungsional tanpa *data-dump*.

---

## 4. Fase Pengembangan (Roadmap)

Pengembangan dilakukan bertahap. Setiap fase harus selesai dalam kondisi build & test hijau sebelum lanjut ke fase berikutnya.

### Fase 0 — Pemangkasan & Pembersihan Base Code
- Hapus modul non-fokus: Docker (`app_docker*.go`, `backend/dockerinfo/`, `components/docker/`), Database Explorer (`db_handlers.go`, `backend/dbmanager/`, submodule `backend/dbexplorer/`, `DbExplorer.jsx`), VirtualBox (`app_vbox.go`, `backend/vboxinfo/`), dan Account/Sync Server (`app_account.go`, `backend/account/`, UI account selain `VaultUnlock`).
- Evaluasi dan putuskan apakah RDP & VNC tetap dipertahankan atau ikut dilepas.
- Rapikan `go.mod`, `App` struct di `ssh-gui/app.go`, dan navigasi/tab di `frontend/src/App.jsx`.
- **Target selesai:** Aplikasi kompilasi bersih (`go build` + `npm run build`) dengan fitur inti SSH, Local Terminal, SFTP, Tunnel, dan Local Vault tetap berfungsi.

### Fase 1 — Security Lock (Password, PIN, & Windows Hello)
- **Vault Core:** Pertahankan Master Password (Argon2id + AES-GCM) sebagai akar enkripsi `masterKey`.
- **Quick PIN Unlock:** Tambahkan dukungan PIN lokal (dengan batas percobaan gagal / exponential backoff; jika melewati batas, wajib fallback ke Master Password).
- **Windows Hello Integration (Windows):**
  - Deteksi ketersediaan perangkat biometrik/Hello (`UserConsentVerifier.CheckAvailabilityAsync` melalui WinRT/CGo atau helper Windows API).
  - Simpan salinan `masterKey` yang terbungkus **Windows DPAPI** (`CryptProtectData` per-user) dan hanya buka/dekripsi setelah verifikasi Windows Hello (kamera/wajah, fingerprint, atau Hello PIN) berhasil.
  - Fallback otomatis ke PIN/Master Password jika perangkat tidak memiliki kamera/fingerprint atau verifikasi Hello dibatalkan.
- **Auto-Lock & Memory Hygiene:**
  - Lock otomatis saat idle timeout, sistem sleep/lock screen, atau tombol/shortcut lock manual.
  - Saat terkunci, nolkan `masterKey` di memori dan kunci seluruh UI ke layar `VaultUnlock` (tanpa menutup sesi SSH yang boleh tetap berjalan atau sesuai kebijakan user).
- **Target selesai:** User bisa setup & memilih metode unlock (Password, PIN, atau Windows Hello) dari Settings dan layar lock.

### Fase 2 — SSH Key Vault & Parser `.ppk`
- **Storage (`backend/storage/`):** Tambah tabel `ssh_keys` untuk menyimpan nama key, algoritma, fingerprint SHA256, public key, serta private key & passphrase yang terenkripsi dengan `masterKey`.
- **Parser & Importer:**
  - Dukung import format OpenSSH/PEM standar.
  - Buat parser `.ppk` (PuTTY Private Key v2 & v3, termasuk Argon2id pada v3 dan AES-256-CBC pada v2) untuk konversi ke `ssh.Signer` / OpenSSH.
  - Tambah generator SSH key baru (Ed25519 / RSA) langsung dari UI.
- **Integrasi Koneksi:** Ubah `models.Connection` agar bisa memilih key langsung dari Key Vault (`KeyID`) selain `PrivateKeyPath` di disk.
- **Target selesai:** User dapat mengimpor `.ppk`/OpenSSH key ke Vault terenkripsi dan memakainya untuk login SSH tanpa mengetik ulang passphrase.

### Fase 3 — Pageant-Style SSH Agent & System Tray
- **In-Memory Agent (`backend/sshagent/`):**
  - Implementasi keyring memakai `golang.org/x/crypto/ssh/agent` (`agent.NewKeyring()`).
  - Fitur Load/Unload key ke agent, status key aktif, dan **Agent Forwarding** pada sesi SSH.
  - Saat Vault di-lock (Fase 1), otomatis panggil `RemoveAll()` pada keyring agar tidak ada key tersisa di memori.
- **OS Agent Listener (Integrasi Tool Eksternal):**
  - Windows: expose Named Pipe `\\.\pipe\openssh-ssh-agent` (kompatibel dengan OpenSSH & Git for Windows) dan opsional IPC Pageant (`WM_COPYDATA` / shared memory) untuk PuTTY/WinSCP klasik.
  - Linux/macOS: expose Unix domain socket (`SSH_AUTH_SOCK`).
- **System Tray (Wails v3):** Tambahkan `SystemTray` di `main.go` dengan menu cepat (Show/Hide Window, Lock Vault, status key ter-load, Quit) agar aplikasi berjalan di background layaknya Pageant.
- **Target selesai:** `git` dan `ssh` CLI eksternal dapat memakai key yang di-unlock di `keytty`, dan aplikasi tetap melayani agent dari system tray.

### Fase 4 — Polish UI/UX (`taste-ui` + `antislop-ui`) & Fitur Pendukung
- Terapkan **Design Read** dan **Three Dials** (`taste-ui`) + filter `antislop-ui` (`during` mode) untuk menyatukan tampilan Sidebar Host, Terminal Tabs, Key Vault/Agent Manager, SFTP, dan Lock Screen.
- Tambah fitur produktivitas opsional: **Snippets / Quick Commands**, import/export konfigurasi sesi PuTTY (Registry/file), dan dukungan **Serial / Telnet** jika dibutuhkan.
- Setup build script & installer Windows (`scripts/release-windows.sh` / NSIS).
- **Target selesai:** Lolos `antislop` Delivery Gate, build release berjalan stabil di Windows.

