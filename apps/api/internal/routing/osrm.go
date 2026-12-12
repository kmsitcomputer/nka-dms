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

type Coordinate struct {
	Longitude float64 `json:"longitude"`
	Latitude  float64 `json:"latitude"`
}

type OSRMClient struct {
	CarURL        string
	MotorcycleURL string
	HTTPClient    *http.Client
}

func NewOSRMClient(carURL, motorcycleURL string) *OSRMClient {
	return &OSRMClient{
		CarURL:        strings.TrimRight(carURL, "/"),
		MotorcycleURL: strings.TrimRight(motorcycleURL, "/"),
		HTTPClient:    &http.Client{Timeout: 30 * time.Second},
	}
}

type osrmTripResponse struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Trips   []struct {
		Distance float64         `json:"distance"`
		Duration float64         `json:"duration"`
		Geometry json.RawMessage `json:"geometry"`
		Legs     []struct {
			Distance float64 `json:"distance"`
			Duration float64 `json:"duration"`
		} `json:"legs"`
	} `json:"trips"`
	Waypoints []struct {
		WaypointIndex int       `json:"waypoint_index"`
		Location      []float64 `json:"location"`
		Name          string    `json:"name"`
	} `json:"waypoints"`
}

type osrmRouteResponse struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Routes  []struct {
		Distance float64         `json:"distance"`
		Duration float64         `json:"duration"`
		Geometry json.RawMessage `json:"geometry"`
		Legs     []struct {
			Distance float64 `json:"distance"`
			Duration float64 `json:"duration"`
		} `json:"legs"`
	} `json:"routes"`
	Waypoints []struct {
		Location []float64 `json:"location"`
		Name     string    `json:"name"`
	} `json:"waypoints"`
}

// Directions preserves the input stop order and asks OSRM's Route service for
// the corresponding road route.
func (c *OSRMClient) Directions(ctx context.Context, profile string, coordinates []Coordinate) (map[string]any, error) {
	if len(coordinates) < 2 || len(coordinates) > 100 {
		return nil, fmt.Errorf("coordinates must contain between 2 and 100 stops")
	}
	base, err := c.profileURL(profile)
	if err != nil {
		return nil, err
	}
	parts := make([]string, 0, len(coordinates))
	for _, point := range coordinates {
		if point.Longitude < -180 || point.Longitude > 180 || point.Latitude < -90 || point.Latitude > 90 {
			return nil, fmt.Errorf("coordinate is outside valid longitude/latitude range")
		}
		parts = append(parts, fmt.Sprintf("%.7f,%.7f", point.Longitude, point.Latitude))
	}
	endpoint := base + "/route/v1/driving/" + strings.Join(parts, ";")
	requestURL, err := url.Parse(endpoint)
	if err != nil {
		return nil, err
	}
	query := requestURL.Query()
	query.Set("overview", "full")
	query.Set("geometries", "geojson")
	query.Set("steps", "true")
	requestURL.RawQuery = query.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, requestURL.String(), nil)
	if err != nil {
		return nil, err
	}
	client := c.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, fmt.Errorf("OSRM route request returned HTTP %d", res.StatusCode)
	}
	var result osrmRouteResponse
	if err := json.NewDecoder(res.Body).Decode(&result); err != nil {
		return nil, err
	}
	if result.Code != "Ok" || len(result.Routes) == 0 || len(result.Waypoints) != len(coordinates) {
		if result.Message == "" {
			result.Message = result.Code
		}
		return nil, fmt.Errorf("OSRM route failed: %s", result.Message)
	}
	route := result.Routes[0]
	return map[string]any{
		"provider": "KMSITRouting/OSRM", "profile": profile,
		"distanceMeters": route.Distance, "durationSeconds": route.Duration,
		"legs": route.Legs, "geometry": route.Geometry, "waypoints": result.Waypoints,
	}, nil
}

// Optimize uses OSRM's Trip service. Its TSP result is an approximation, as
// documented by OSRM; the supplied first and last stops remain fixed.
func (c *OSRMClient) Optimize(ctx context.Context, profile string, coordinates []Coordinate) (map[string]any, error) {
	if len(coordinates) < 2 || len(coordinates) > 100 {
		return nil, fmt.Errorf("coordinates must contain between 2 and 100 stops")
	}
	base, err := c.profileURL(profile)
	if err != nil {
		return nil, err
	}
	parts := make([]string, 0, len(coordinates))
	for _, point := range coordinates {
		if point.Longitude < -180 || point.Longitude > 180 || point.Latitude < -90 || point.Latitude > 90 {
			return nil, fmt.Errorf("coordinate is outside valid longitude/latitude range")
		}
		parts = append(parts, fmt.Sprintf("%.7f,%.7f", point.Longitude, point.Latitude))
	}
	endpoint := base + "/trip/v1/driving/" + strings.Join(parts, ";")
	requestURL, err := url.Parse(endpoint)
	if err != nil {
		return nil, err
	}
	query := requestURL.Query()
	query.Set("roundtrip", "false")
	query.Set("source", "first")
	query.Set("destination", "last")
	query.Set("overview", "full")
	query.Set("geometries", "geojson")
	requestURL.RawQuery = query.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, requestURL.String(), nil)
	if err != nil {
		return nil, err
	}
	client := c.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, fmt.Errorf("OSRM trip request returned HTTP %d", res.StatusCode)
	}
	var result osrmTripResponse
	if err := json.NewDecoder(res.Body).Decode(&result); err != nil {
		return nil, err
	}
	if result.Code != "Ok" || len(result.Trips) != 1 || len(result.Waypoints) != len(coordinates) {
		if result.Message == "" {
			result.Message = result.Code
		}
		return nil, fmt.Errorf("OSRM trip failed: %s", result.Message)
	}
	order := make([]int, 0, len(result.Waypoints))
	for _, point := range result.Waypoints {
		order = append(order, point.WaypointIndex)
	}
	trip := result.Trips[0]
	return map[string]any{
		"provider":        "KMSITRouting/OSRM",
		"profile":         profile,
		"optimizedOrder":  order,
		"distanceMeters":  trip.Distance,
		"durationSeconds": trip.Duration,
		"legs":            trip.Legs,
		"geometry":        trip.Geometry,
		"waypoints":       result.Waypoints,
		"optimization":    "OSRM trip heuristic; approximate TSP",
	}, nil
}

func (c *OSRMClient) profileURL(profile string) (string, error) {
	switch profile {
	case "car":
		if c.CarURL == "" {
			return "", fmt.Errorf("KMSITRouting OSRM car URL is not configured")
		}
		return c.CarURL, nil
	case "motorcycle":
		if c.MotorcycleURL == "" {
			return "", fmt.Errorf("KMSITRouting OSRM motorcycle URL is not configured")
		}
		return c.MotorcycleURL, nil
	default:
		return "", fmt.Errorf("profile must be car or motorcycle")
	}
}
