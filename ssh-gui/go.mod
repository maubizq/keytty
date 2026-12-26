module ssh-gui

go 1.26.0

require (
	github.com/Microsoft/go-winio v0.6.4
	github.com/UserExistsError/conpty v0.1.4
	github.com/bouncyball-git/gopher-rdp v1.0.8
	github.com/coder/websocket v1.8.14
	github.com/creack/pty v1.1.24
	github.com/google/uuid v1.6.0
	github.com/pkg/sftp v1.13.13
	github.com/wailsapp/wails/v3 v3.0.0-beta.4
	golang.org/x/crypto v0.56.0
	golang.org/x/sys v0.49.0
	gopkg.in/yaml.v3 v3.0.1
	modernc.org/sqlite v1.51.0
)

require (
	github.com/adrg/xdg v0.5.3 // indirect
	github.com/davecgh/go-spew v1.1.2-0.20180830191138-d8f796af33cc // indirect
	github.com/dustin/go-humanize v1.0.1 // indirect
	github.com/go-ole/go-ole v1.3.0 // indirect
	github.com/godbus/dbus/v5 v5.2.2 // indirect
	github.com/jchv/go-winloader v0.0.0-20250406163304-c1995be93bd1 // indirect
	github.com/kr/fs v0.1.0 // indirect
	github.com/kr/pretty v0.3.1 // indirect
	github.com/mattn/go-colorable v0.1.14 // indirect
	github.com/mattn/go-isatty v0.0.20 // indirect
	github.com/ncruces/go-strftime v1.0.0 // indirect
	github.com/pmezard/go-difflib v1.0.1-0.20181226105442-5d4384ee4fb2 // indirect
	github.com/remyoudompheng/bigfft v0.0.0-20230129092748-24d4a6f8daec // indirect
	github.com/rogpeppe/go-internal v1.14.1 // indirect
	golang.org/x/mod v0.41.0 // indirect
	gopkg.in/check.v1 v1.0.0-20201130134442-10cb98267c6c // indirect
	modernc.org/libc v1.72.3 // indirect
	modernc.org/mathutil v1.7.1 // indirect
	modernc.org/memory v1.11.0 // indirect
)

// gopher-rdp v1.0.8 core with verified TLS, mandatory NLA and cancellable dial.
replace github.com/bouncyball-git/gopher-rdp => ./third_party/gopher-rdp
