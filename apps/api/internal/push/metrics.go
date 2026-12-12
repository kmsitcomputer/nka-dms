package push

import (
	"fmt"
	"strings"
)

// PrometheusDeliveryMetrics renders bounded, token-free provider aggregates.
// The counters are process-local; Prometheus handles process restarts as counter resets.
func PrometheusDeliveryMetrics(stats map[string]DeliveryStats) string {
	var out strings.Builder
	out.WriteString("# HELP nka_push_delivery_attempts_total Push delivery attempts by provider.\n")
	out.WriteString("# TYPE nka_push_delivery_attempts_total counter\n")
	out.WriteString("# HELP nka_push_delivery_delivered_total Push deliveries accepted by provider.\n")
	out.WriteString("# TYPE nka_push_delivery_delivered_total counter\n")
	out.WriteString("# HELP nka_push_delivery_failed_total Push delivery attempts that failed.\n")
	out.WriteString("# TYPE nka_push_delivery_failed_total counter\n")
	out.WriteString("# HELP nka_push_delivery_last_attempt_timestamp_seconds Unix timestamp of the last provider attempt.\n")
	out.WriteString("# TYPE nka_push_delivery_last_attempt_timestamp_seconds gauge\n")
	for _, provider := range []string{"fcm", "apns"} {
		value := stats[provider]
		fmt.Fprintf(&out, "nka_push_delivery_attempts_total{provider=%q} %d\n", provider, value.Attempts)
		fmt.Fprintf(&out, "nka_push_delivery_delivered_total{provider=%q} %d\n", provider, value.Delivered)
		fmt.Fprintf(&out, "nka_push_delivery_failed_total{provider=%q} %d\n", provider, value.Failed)
		if value.LastAttemptAt != nil {
			fmt.Fprintf(&out, "nka_push_delivery_last_attempt_timestamp_seconds{provider=%q} %d.%09d\n", provider, value.LastAttemptAt.Unix(), value.LastAttemptAt.Nanosecond())
		}
	}
	return out.String()
}
