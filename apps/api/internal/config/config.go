package config

import (
	"os"
	"strings"
)

type Config struct {
	Env                       string
	HTTPAddr                  string
	DatabaseURL               string
	RedisURL                  string
	StoragePath               string
	SessionSecret             string
	CORSOrigins               []string
	KMSITRoutingURL           string
	KMSITRoutingAPIKey        string
	KMSITRoutingCarURL        string
	KMSITRoutingMotorcycleURL string
	FCMServiceAccountJSON     string
	FCMServiceAccountFile     string
	APNSKeyFile               string
	APNSKeyID                 string
	APNSTeamID                string
	APNSTopic                 string
	APNSProduction            bool
}

func Load() Config {
	origins := strings.Split(os.Getenv("NKA_CORS_ORIGINS"), ",")
	for i := range origins {
		origins[i] = strings.TrimSpace(origins[i])
	}
	return Config{
		Env:                       getenv("NKA_ENV", "development"),
		HTTPAddr:                  getenv("NKA_HTTP_ADDR", ":8080"),
		DatabaseURL:               os.Getenv("NKA_DATABASE_URL"),
		RedisURL:                  os.Getenv("NKA_REDIS_URL"),
		StoragePath:               getenv("NKA_STORAGE_PATH", "./data/media"),
		SessionSecret:             os.Getenv("NKA_SESSION_SECRET"),
		CORSOrigins:               origins,
		KMSITRoutingURL:           os.Getenv("NKA_KMSIT_ROUTING_BASE_URL"),
		KMSITRoutingAPIKey:        os.Getenv("NKA_KMSIT_ROUTING_API_KEY"),
		KMSITRoutingCarURL:        os.Getenv("NKA_KMSIT_ROUTING_OSRM_CAR_URL"),
		KMSITRoutingMotorcycleURL: os.Getenv("NKA_KMSIT_ROUTING_OSRM_MOTORCYCLE_URL"),
		FCMServiceAccountJSON:     os.Getenv("NKA_FCM_SERVICE_ACCOUNT_JSON"),
		FCMServiceAccountFile:     os.Getenv("NKA_FCM_SERVICE_ACCOUNT_FILE"),
		APNSKeyFile:               os.Getenv("NKA_APNS_KEY_FILE"),
		APNSKeyID:                 os.Getenv("NKA_APNS_KEY_ID"),
		APNSTeamID:                os.Getenv("NKA_APNS_TEAM_ID"),
		APNSTopic:                 os.Getenv("NKA_APNS_TOPIC"),
		APNSProduction:            os.Getenv("NKA_APNS_PRODUCTION") == "true",
	}
}

func getenv(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
