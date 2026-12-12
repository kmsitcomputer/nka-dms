package syncpolicy

// QueueStatus marks a field sync that arrives after the branch day is finalized.
// The row is retained for Admin review. This does not invent a settlement outcome.
func QueueStatus(closingFinalized bool) string {
	if closingFinalized {
		return "late_after_closing"
	}
	return "pending"
}

func CanRetry(attempts int) bool {
	return attempts >= 0 && attempts < 8
}
