package server

import (
	"errors"
	"strings"
)

var errNoOrderReasonRequired = errors.New("buat pesanan untuk toko ini atau isi alasan jika kunjungan tanpa pesanan")
var errNoOrderReasonTooLong = errors.New("alasan maksimal 500 karakter")

func visitCompletion(hasSubmittedSale bool, rawReason string) (string, *string, error) {
	reason := strings.TrimSpace(rawReason)
	if len(reason) > 500 {
		return "", nil, errNoOrderReasonTooLong
	}
	if !hasSubmittedSale && reason == "" {
		return "", nil, errNoOrderReasonRequired
	}
	if hasSubmittedSale {
		return "checked_out_with_order", nil, nil
	}
	return "checked_out_without_order", &reason, nil
}
