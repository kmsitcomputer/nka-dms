package main

import (
	"context"
	"log/slog"
	"os"

	"github.com/hibiken/asynq"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	srv := asynq.NewServer(asynq.RedisClientOpt{Addr: "redis:6379"}, asynq.Config{Concurrency: 4})
	mux := asynq.NewServeMux()
	mux.HandleFunc("nka:notify", func(ctx context.Context, t *asynq.Task) error {
		slog.Info("worker task", "type", t.Type())
		return nil
	})
	mux.HandleFunc("nka:sync-retry", func(ctx context.Context, t *asynq.Task) error {
		slog.Info("sync retry requested", "payload_bytes", len(t.Payload()))
		return nil
	})
	if err := srv.Run(mux); err != nil {
		slog.Error("worker", "err", err)
		os.Exit(1)
	}
}