package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/config"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/db"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/server"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))
	cfg := config.Load()
	if cfg.DatabaseURL == "" {
		slog.Error("NKA_DATABASE_URL required")
		os.Exit(1)
	}
	ctx := context.Background()
	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		slog.Error("db", "err", err)
		os.Exit(1)
	}
	defer pool.Close()

	srv := server.New(cfg, pool)
	go func() {
		if err := srv.ListenAndServe(); err != nil {
			slog.Error("serve", "err", err)
			os.Exit(1)
		}
	}()

	ch := make(chan os.Signal, 1)
	signal.Notify(ch, syscall.SIGINT, syscall.SIGTERM)
	<-ch
	slog.Info("shutdown")
}