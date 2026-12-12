package server

import "testing"

func TestMediaDigestHexMatchesSHA256Vectors(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{name: "empty", input: "", want: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"},
		{name: "abc", input: "abc", want: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"},
		{name: "single high byte", input: "\xff", want: "a8100ae6aa1940d0b663bb31cd466142ebbdbd5187131b92d93818987832eb89"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := mediaDigestHex([]byte(tt.input)); got != tt.want {
				t.Fatalf("mediaDigestHex(%q) = %s, want %s", tt.input, got, tt.want)
			}
		})
	}
}
