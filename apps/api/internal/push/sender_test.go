package push

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestConfiguredRequiresProviderCredentials(t *testing.T) {
	s := New(Config{})
	if s.Configured("fcm") || s.Configured("apns") {
		t.Fatal("empty provider config must not report configured")
	}
	s = New(Config{FCMServiceAccountJSON: `{"project_id":"p","client_email":"e","private_key":"k"}`})
	if !s.Configured("fcm") || s.Configured("apns") {
		t.Fatal("FCM config must enable FCM only")
	}
	s = New(Config{APNSKeyFile: "key.p8", APNSKeyID: "key", APNSTeamID: "team", APNSTopic: "bundle"})
	if s.Configured("fcm") || !s.Configured("apns") {
		t.Fatal("complete APNs config must enable APNs only")
	}
}

func TestPrometheusDeliveryMetricsUsesBoundedTokenFreeSeries(t *testing.T) {
	at := time.Date(2026, 12, 9, 3, 0, 0, 123, time.UTC)
	text := PrometheusDeliveryMetrics(map[string]DeliveryStats{
		"fcm":                {Attempts: 3, Delivered: 2, Failed: 1, LastAttemptAt: &at},
		"unexpected-label\"": {Attempts: 99},
	})
	for _, want := range []string{
		`nka_push_delivery_attempts_total{provider="fcm"} 3`,
		`nka_push_delivery_delivered_total{provider="fcm"} 2`,
		`nka_push_delivery_failed_total{provider="fcm"} 1`,
		`nka_push_delivery_last_attempt_timestamp_seconds{provider="fcm"} 1796785200.000000123`,
		`nka_push_delivery_attempts_total{provider="apns"} 0`,
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("Prometheus metrics missing %q:\n%s", want, text)
		}
	}
	if strings.Contains(text, "unexpected-label") || strings.Contains(text, "token") {
		t.Fatalf("metrics include an unbounded label or token data:\n%s", text)
	}
}

func TestSendRejectsUnsupportedProvider(t *testing.T) {
	if err := New(Config{}).Send(context.Background(), "other", "token", "title", "body", "/home"); err == nil {
		t.Fatal("unsupported provider must fail")
	}
}

func TestDeliveryMetricsRecordAggregateOutcomeWithoutPayload(t *testing.T) {
	s := New(Config{})
	if err := s.Send(context.Background(), "fcm", "secret-device-token", "private title", "private body", "/private"); err == nil {
		t.Fatal("unconfigured provider should fail")
	}
	stats := s.DeliveryMetrics()["fcm"]
	if stats.Attempts != 1 || stats.Failed != 1 || stats.Delivered != 0 || stats.LastStatus != "failed" || stats.LastAttemptAt == nil {
		t.Fatalf("unexpected failed delivery metrics: %+v", stats)
	}

	// Simulate a successful provider response at the delivery accounting boundary.
	s.recordDelivery("apns", nil)
	stats = s.DeliveryMetrics()["apns"]
	if stats.Attempts != 1 || stats.Delivered != 1 || stats.Failed != 0 || stats.LastStatus != "delivered" {
		t.Fatalf("unexpected successful delivery metrics: %+v", stats)
	}

	// Snapshots must not expose mutable internal counters.
	stats.Attempts = 99
	if got := s.DeliveryMetrics()["apns"].Attempts; got != 1 {
		t.Fatalf("metrics snapshot mutated internal state: %d", got)
	}
	for _, metric := range s.DeliveryMetrics() {
		if metric.LastAttemptAt == nil {
			t.Fatal("delivery timestamp should be present")
		}
	}
}
