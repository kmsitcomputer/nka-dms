package business

import "math"

// ProgressiveFee calculates daily fee in IDR using half-up rounding once at the end.
// cartonEquivalent uses fractional carton for fee only (per SKU conversion).
func ProgressiveFee(tiers []FeeTier, totalCartonEquivalent float64) int64 {
	if totalCartonEquivalent <= 0 || len(tiers) == 0 {
		return 0
	}
	var total float64
	remaining := totalCartonEquivalent
	for _, t := range tiers {
		if remaining <= 0 {
			break
		}
		span := t.Max - t.Min
		if t.Max <= 0 {
			span = remaining
		}
		take := remaining
		if span > 0 && take > span {
			take = span
		}
		total += take * float64(t.RateIDR)
		remaining -= take
	}
	return int64(math.Round(total))
}

type FeeTier struct {
	Min     float64
	Max     float64
	RateIDR int64
}

func PcsToCartonEquivalent(qtyPcs int, pcsPerCarton int) float64 {
	if pcsPerCarton <= 0 {
		return 0
	}
	return float64(qtyPcs) / float64(pcsPerCarton)
}

func FormatQtyDisplay(qtyPcs int, pcsPerCarton int) (cartons int, pcsRemainder int) {
	if pcsPerCarton <= 0 {
		return 0, qtyPcs
	}
	cartons = qtyPcs / pcsPerCarton
	pcsRemainder = qtyPcs % pcsPerCarton
	return cartons, pcsRemainder
}