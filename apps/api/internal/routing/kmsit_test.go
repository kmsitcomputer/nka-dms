package routing

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestKMSITGatewayRouteUsesPrimeClassyContract(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/api/v1/routes" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		if r.Header.Get("X-API-Key") != "test-key" {
			t.Errorf("X-API-Key missing or incorrect")
		}
		if r.URL.Query().Get("profile") != "motorcycle" {
			t.Errorf("profile = %q", r.URL.Query().Get("profile"))
		}
		if r.URL.Query().Get("coordinates") != "107.6000000,-6.9000000;107.6500000,-6.9500000" {
			t.Errorf("coordinates = %q", r.URL.Query().Get("coordinates"))
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"distance_m":2471.4,"duration_s":231.1}`))
	}))
	defer server.Close()

	client := NewClient(server.URL, "test-key")
	status, body, err := client.Route(context.Background(), "motorcycle", []Coordinate{
		{Longitude: 107.6, Latitude: -6.9},
		{Longitude: 107.65, Latitude: -6.95},
	})
	if err != nil {
		t.Fatal(err)
	}
	if status != http.StatusOK || !json.Valid(body) {
		t.Fatalf("status=%d body=%s", status, body)
	}
}

func TestKMSITGatewayRouteRejectsMissingKeyAndInvalidProfile(t *testing.T) {
	client := NewClient("http://localhost", "")
	if _, _, err := client.Route(context.Background(), "car", []Coordinate{{Longitude: 1, Latitude: 1}, {Longitude: 2, Latitude: 2}}); err == nil {
		t.Fatal("expected missing key error")
	}
	client.APIKey = "test-key"
	if _, _, err := client.Route(context.Background(), "walking", []Coordinate{{Longitude: 1, Latitude: 1}, {Longitude: 2, Latitude: 2}}); err == nil {
		t.Fatal("expected invalid profile error")
	}
}
