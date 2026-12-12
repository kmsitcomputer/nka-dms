package server

import "testing"

func TestSortAndValidateFeeTiers(t *testing.T) {
	valid := []feeTierInput{{MinCarton: 5, MaxCarton: 0, RateIDR: 2500}, {MinCarton: 0, MaxCarton: 5, RateIDR: 1000}}
	if !sortAndValidateFeeTiers(valid) || valid[0].MinCarton != 0 {
		t.Fatalf("expected valid tiers to be sorted and accepted: %#v", valid)
	}
	invalid := [][]feeTierInput{
		{{MinCarton: 1, MaxCarton: 0, RateIDR: 1000}},
		{{MinCarton: 0, MaxCarton: 5, RateIDR: 1000}, {MinCarton: 6, MaxCarton: 0, RateIDR: 2000}},
		{{MinCarton: 0, MaxCarton: 0, RateIDR: 1000}, {MinCarton: 0, MaxCarton: 0, RateIDR: 2000}},
	}
	for _, tiers := range invalid {
		if sortAndValidateFeeTiers(tiers) {
			t.Fatalf("expected invalid tier shape to be rejected: %#v", tiers)
		}
	}
}
