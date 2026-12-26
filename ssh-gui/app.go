package main

import (
	"context"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"ssh-gui/backend/sessions"
	"ssh-gui/backend/sshagent"
	"ssh-gui/backend/storage"
	"ssh-gui/backend/transfers"
	"ssh-gui/backend/tunnels"
)

type App struct {
	sessionManager *sessions.SessionManager
	vncSessions    sync.Map
	rdpSessions    sync.Map

	database *storage.Database

	transferManager *transfers.Manager
	activeTransfers sync.Map

	tunnelManager *tunnels.Manager
	sshAgent      *sshagent.Manager
	onTrayUpdate  func()

	masterKey   []byte
	masterKeyMu sync.RWMutex
	pinMu       sync.Mutex

	// Host key verification: maps unique channelKey to approval channel.
	hostKeyChannels sync.Map

	// connectAttempts maps connectionID -> cancel func so CancelConnect can abort mid-dial.
	connectAttempts sync.Map
	appVersion      string
}

func NewApp() *App {
	dbPath, err := storage.DatabasePath()
	if err != nil {
		panic(err)
	}

	db, err := storage.NewDatabase(dbPath)
	if err != nil {
		panic(err)
	}

	if err := db.Migrate(); err != nil {
		panic(err)
	}

	return &App{
		sessionManager:  sessions.NewSessionManager(),
		transferManager: transfers.NewManager(),
		tunnelManager:   tunnels.NewManager(),
		sshAgent:        sshagent.NewManager(),
		database:        db,
	}
}

func (a *App) ServiceStartup(ctx context.Context, options application.ServiceOptions) error {
	if a.sshAgent != nil {
		a.sshAgent.SetOnChange(func() {
			if wailsApp := application.Get(); wailsApp != nil {
				wailsApp.Event.Emit("agent-changed", a.sshAgent.Status())
			}
			a.notifyTrayUpdate()
		})
		go func() {
			_ = a.sshAgent.StartListener()
		}()
	}

	go func() {
		<-ctx.Done()
		if a.sshAgent != nil {
			_ = a.sshAgent.StopListener()
			_ = a.sshAgent.RemoveAll()
		}
		a.vncSessions.Range(func(key, value any) bool { _ = a.CloseVNC(key.(string)); return true })
		a.rdpSessions.Range(func(key, value any) bool { _ = a.CloseRDP(key.(string)); return true })
	}()
	a.startUpdateCheckLoop(ctx)
	return nil
}

func (a *App) notifyTrayUpdate() {
	if a.onTrayUpdate != nil {
		a.onTrayUpdate()
	}
}

// startUpdateCheckLoop checks GitHub Releases on startup and every 24h for the update badge.
func (a *App) startUpdateCheckLoop(parentCtx context.Context) {
	go func() {
		select {
		case <-time.After(3 * time.Second):
		case <-parentCtx.Done():
			return
		}

		_, _ = application.Get().Updater.Check(parentCtx)

		ticker := time.NewTicker(24 * time.Hour)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				_, _ = application.Get().Updater.Check(parentCtx)
			case <-parentCtx.Done():
				return
			}
		}
	}()
}

func (a *App) emitLog(logType string, message string, class string) {
	application.Get().Event.Emit("log-event", map[string]string{
		"time": time.Now().Format("15:04:05"),
		"type": logType,
		"msg":  message,
		"cls":  class,
	})
}

func (a *App) getMasterKey() []byte {
	a.masterKeyMu.RLock()
	defer a.masterKeyMu.RUnlock()
	return a.masterKey
}

func (a *App) setMasterKey(key []byte) {
	a.masterKeyMu.Lock()
	defer a.masterKeyMu.Unlock()
	a.masterKey = key
}

func (a *App) clearMasterKey() {
	a.masterKeyMu.Lock()
	defer a.masterKeyMu.Unlock()
	for i := range a.masterKey {
		a.masterKey[i] = 0
	}
	a.masterKey = nil
}

func (a *App) approveHostKeyChannel(key string, approved bool) {
	if ch, ok := a.hostKeyChannels.Load(key); ok {
		ch.(chan bool) <- approved
	}
}

func (a *App) registerConnectAttempt(connectionID string, cancel context.CancelFunc) {
	a.connectAttempts.Store(connectionID, cancel)
}

func (a *App) clearConnectAttempt(connectionID string) {
	a.connectAttempts.Delete(connectionID)
}

// CancelConnect aborts an in-flight ConnectSSH/ConnectSSHVia call for the given connection.
func (a *App) CancelConnect(connectionID string) {
	if v, ok := a.connectAttempts.Load(connectionID); ok {
		if cancel, ok := v.(context.CancelFunc); ok {
			cancel()
		}
	}
}
