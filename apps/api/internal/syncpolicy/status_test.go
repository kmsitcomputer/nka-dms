package syncpolicy

import "testing"

func TestQueueStatusLateRetained(t *testing.T) {
	if QueueStatus(false) != "pending" {
		t.Fatal("open day")
	}
	if QueueStatus(true) != "late_after_closing" {
		t.Fatal("late rows must be retained, not dropped")
	}
}

func TestCanRetryBound(t *testing.T) {
	if !CanRetry(0) || !CanRetry(7) || CanRetry(8) {
		t.Fatal("retry bound")
	}
}
