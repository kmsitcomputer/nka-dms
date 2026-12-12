package server

import "testing"

func TestSyncAppliedAuditEntityID(t *testing.T) {
	tests := []struct {
		name   string
		result map[string]any
		want   string
		ok     bool
	}{
		{name: "canonical entity ID", result: map[string]any{"id": "visit-123"}, want: "visit-123", ok: true},
		{name: "uploaded file ID", result: map[string]any{"fileId": "file-123"}, want: "file-123", ok: true},
		{name: "missing entity ID", result: map[string]any{"status": "applied"}, ok: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := syncAppliedAuditEntityID(tt.result)
			if got != tt.want || ok != tt.ok {
				t.Fatalf("syncAppliedAuditEntityID() = (%q, %t), want (%q, %t)", got, ok, tt.want, tt.ok)
			}
		})
	}
}
