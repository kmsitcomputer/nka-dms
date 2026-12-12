package business

import "testing"

func TestProgressiveFeeHalfUp(t *testing.T) {
	tiers := []FeeTier{
		{Min: 0, Max: 5, RateIDR: 1000},
		{Min: 5, Max: 10, RateIDR: 2000},
		{Min: 10, Max: 0, RateIDR: 3000},
	}
	got := ProgressiveFee(tiers, 7.5)
	want := int64(1000*5 + 2000*2.5) // 10000
	if got != want {
		t.Fatalf("got %d want %d", got, want)
	}
}

func BenchmarkProgressiveFee(b *testing.B) {
	tiers := []FeeTier{{Min: 0, Max: 10, RateIDR: 1000}, {Min: 10, Max: 0, RateIDR: 2000}}
	for i := 0; i < b.N; i++ {
		ProgressiveFee(tiers, 12.5)
	}
}

func TestFormatQtyDisplay(t *testing.T) {
	c, p := FormatQtyDisplay(25, 12)
	if c != 2 || p != 1 {
		t.Fatalf("got %d carton %d pcs", c, p)
	}
}