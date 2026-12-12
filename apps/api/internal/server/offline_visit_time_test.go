package server

import (
	"testing"
	"time"
)

func TestParseOfflineVisitTime(t *testing.T) {
	t.Run("preserves device visit time in UTC", func(t *testing.T) {
		value := "2026-12-07T10:15:30+07:00"
		got, err := parseOfflineVisitTime(&value)
		if err != nil {
			t.Fatalf("parseOfflineVisitTime() error = %v", err)
		}
		want := time.Date(2026, 12, 7, 3, 15, 30, 0, time.UTC)
		if !got.Equal(want) {
			t.Fatalf("parseOfflineVisitTime() = %s, want %s", got, want)
		}
	})
	t.Run("rejects invalid timestamp", func(t *testing.T) {
		value := "yesterday"
		if _, err := parseOfflineVisitTime(&value); err == nil {
			t.Fatal("parseOfflineVisitTime() accepted an invalid timestamp")
		}
	})
	t.Run("missing timestamp falls back to current UTC time", func(t *testing.T) {
		before := time.Now().UTC().Add(-time.Second)
		got, err := parseOfflineVisitTime(nil)
		if err != nil {
			t.Fatalf("parseOfflineVisitTime() error = %v", err)
		}
		if got.Before(before) || got.Location() != time.UTC {
			t.Fatalf("parseOfflineVisitTime() = %s, want a recent UTC timestamp", got)
		}
	})
}

func TestOfflineClosingDateUsesOriginalSaleDate(t *testing.T) {
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	fallback := time.Date(2026, 12, 9, 2, 0, 0, 0, time.UTC)
	got, err := offlineClosingDate("sale", map[string]any{"transactionAt": "2026-12-07T17:30:00Z"}, fallback, jakarta)
	if err != nil {
		t.Fatal(err)
	}
	if got != "2026-12-08" {
		t.Fatalf("offlineClosingDate() = %s, want original Jakarta business date 2026-12-08", got)
	}
}

func TestOfflineClosingDateFallbacks(t *testing.T) {
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	fallback := time.Date(2026, 12, 8, 17, 30, 0, 0, time.UTC)
	for _, entity := range []string{"sale", "visit"} {
		got, err := offlineClosingDate(entity, map[string]any{}, fallback, jakarta)
		if err != nil {
			t.Fatalf("offlineClosingDate(%s) error = %v", entity, err)
		}
		if got != "2026-12-09" {
			t.Errorf("offlineClosingDate(%s) = %s, want fallback Jakarta date 2026-12-09", entity, got)
		}
	}
}
