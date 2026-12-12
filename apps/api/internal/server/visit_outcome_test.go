package server

import (
	"errors"
	"testing"
)

func TestVisitCompletionRequiresNoOrderReason(t *testing.T) {
	if _, _, err := visitCompletion(false, "  "); !errors.Is(err, errNoOrderReasonRequired) {
		t.Fatalf("expected missing-reason error, got %v", err)
	}
	status, reason, err := visitCompletion(false, "  toko tutup  ")
	if err != nil || status != "checked_out_without_order" || reason == nil || *reason != "toko tutup" {
		t.Fatalf("unexpected no-order result: status=%q reason=%v err=%v", status, reason, err)
	}
	status, reason, err = visitCompletion(true, "")
	if err != nil || status != "checked_out_with_order" || reason != nil {
		t.Fatalf("unexpected ordered result: status=%q reason=%v err=%v", status, reason, err)
	}
	if _, _, err := visitCompletion(false, string(make([]byte, 501))); !errors.Is(err, errNoOrderReasonTooLong) {
		t.Fatalf("expected length error, got %v", err)
	}
}
