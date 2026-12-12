package server

import "testing"

func TestProductUnitPriceRoundsToNearestRupiahHalfUp(t *testing.T) {
	tests := []struct {
		name         string
		carton       int64
		pcsPerCarton int
		want         int64
	}{
		{name: "exact division", carton: 112500, pcsPerCarton: 24, want: 4688},
		{name: "round down", carton: 112499, pcsPerCarton: 24, want: 4687},
		{name: "round up", carton: 112511, pcsPerCarton: 24, want: 4688},
		{name: "half rupiah rounds upward", carton: 5, pcsPerCarton: 2, want: 3},
		{name: "integer unit", carton: 217500, pcsPerCarton: 12, want: 18125},
		{name: "invalid conversion", carton: 500, pcsPerCarton: 0, want: 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := productUnitPrice(tt.carton, tt.pcsPerCarton); got != tt.want {
				t.Fatalf("productUnitPrice(%d, %d) = %d, want %d", tt.carton, tt.pcsPerCarton, got, tt.want)
			}
		})
	}
}
