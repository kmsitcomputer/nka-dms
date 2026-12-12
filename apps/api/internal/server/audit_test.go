package server

import "testing"

func TestNormalizedAuditMetadata(t *testing.T) {
	t.Run("omitted metadata becomes a non-nil empty object", func(t *testing.T) {
		got := normalizedAuditMetadata(nil)
		if got == nil {
			t.Fatal("metadata must not bind as SQL NULL")
		}
		if len(got) != 0 {
			t.Fatalf("expected empty metadata object, got %#v", got)
		}
	})

	t.Run("provided metadata is preserved", func(t *testing.T) {
		input := map[string]any{"roleCode": "CENTRAL"}
		got := normalizedAuditMetadata(input)
		if got["roleCode"] != "CENTRAL" {
			t.Fatalf("provided metadata was not preserved: %#v", got)
		}
	})
}
