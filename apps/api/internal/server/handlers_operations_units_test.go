package server

import "testing"

func TestManifestUnitTotal(t *testing.T) {
	tests := []struct {
		name      string
		cartons   int
		pcs       int
		perCarton int
		want      int
		wantError bool
	}{
		{name: "cartons and loose pcs", cartons: 2, pcs: 5, perCarton: 24, want: 53},
		{name: "pcs only", pcs: 7, perCarton: 40, want: 7},
		{name: "zero", perCarton: 12, want: 0},
		{name: "negative pcs", pcs: -1, perCarton: 24, wantError: true},
		{name: "invalid conversion", cartons: 1, perCarton: 0, wantError: true},
		{name: "overflow", cartons: int(^uint(0) >> 1), pcs: 1, perCarton: 2, wantError: true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := manifestUnitTotal(test.cartons, test.pcs, test.perCarton)
			if test.wantError {
				if err == nil {
					t.Fatalf("expected validation error, got %d", got)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if got != test.want {
				t.Fatalf("got %d, want %d", got, test.want)
			}
		})
	}
}
