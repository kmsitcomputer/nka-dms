package routing

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Client proxies to KMSITRouting gateway when base URL is configured.
// Contract follows the tested PrimeClassy integration: GET /api/v1/routes,
// X-API-Key, profile and semicolon-separated longitude,latitude pairs.
type Client struct {
	BaseURL    string
	APIKey     string
	HTTPClient *http.Client
}

func NewClient(baseURL, apiKey string) *Client {
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"), APIKey: apiKey,
		HTTPClient: &http.Client{
			Timeout: 30 * time.Second,
		},
	}
}

func (c *Client) Route(ctx context.Context, profile string, coordinates []Coordinate) (int, json.RawMessage, error) {
	if c.BaseURL == "" {
		return 0, nil, fmt.Errorf("routing base URL not configured")
	}
	if c.APIKey == "" {
		return 0, nil, fmt.Errorf("routing API key not configured")
	}
	if len(coordinates) < 2 || len(coordinates) > 100 {
		return 0, nil, fmt.Errorf("coordinates must contain between 2 and 100 stops")
	}
	if profile != "car" && profile != "motorcycle" {
		return 0, nil, fmt.Errorf("profile must be car or motorcycle")
	}
	parts := make([]string, 0, len(coordinates))
	for _, point := range coordinates {
		if point.Longitude < -180 || point.Longitude > 180 || point.Latitude < -90 || point.Latitude > 90 {
			return 0, nil, fmt.Errorf("coordinate is outside valid longitude/latitude range")
		}
		parts = append(parts, fmt.Sprintf("%.7f,%.7f", point.Longitude, point.Latitude))
	}
	query := url.Values{}
	query.Set("profile", profile)
	query.Set("coordinates", strings.Join(parts, ";"))
	endpoint := c.BaseURL + "/api/v1/routes?" + query.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("X-API-Key", c.APIKey)
	req.Header.Set("Accept", "application/json")
	client := c.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	res, err := client.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer res.Body.Close()
	var raw json.RawMessage
	err = json.NewDecoder(res.Body).Decode(&raw)
	if err != nil {
		return res.StatusCode, nil, err
	}
	if !json.Valid(raw) {
		return res.StatusCode, nil, fmt.Errorf("routing gateway returned invalid JSON")
	}
	return res.StatusCode, raw, nil
}
