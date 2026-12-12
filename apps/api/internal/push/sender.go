package push

import (
	"bytes"
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/http2"
)

type Config struct {
	FCMServiceAccountJSON string
	FCMServiceAccountFile string
	APNSKeyFile           string
	APNSKeyID             string
	APNSTeamID            string
	APNSTopic             string
	APNSProduction        bool
}

type Sender struct {
	cfg       Config
	client    *http.Client
	mu        sync.Mutex
	fcmToken  string
	fcmExpiry time.Time
	statsMu   sync.Mutex
	stats     map[string]*DeliveryStats
}

// DeliveryStats intentionally contains only aggregate counters and timestamps.
// Device tokens and notification contents are never retained for monitoring.
type DeliveryStats struct {
	Attempts      uint64     `json:"attempts"`
	Delivered     uint64     `json:"delivered"`
	Failed        uint64     `json:"failed"`
	LastAttemptAt *time.Time `json:"lastAttemptAt,omitempty"`
	LastStatus    string     `json:"lastStatus,omitempty"`
}

func New(cfg Config) *Sender {
	return &Sender{cfg: cfg, client: &http.Client{Timeout: 8 * time.Second}, stats: make(map[string]*DeliveryStats)}
}
func (s *Sender) Configured(platform string) bool {
	if platform == "fcm" {
		return s.cfg.FCMServiceAccountJSON != "" || s.cfg.FCMServiceAccountFile != ""
	}
	return platform == "apns" && s.cfg.APNSKeyFile != "" && s.cfg.APNSKeyID != "" && s.cfg.APNSTeamID != "" && s.cfg.APNSTopic != ""
}
func (s *Sender) Send(ctx context.Context, platform, deviceToken, title, body, deepLink string) error {
	err := s.send(ctx, platform, deviceToken, title, body, deepLink)
	s.recordDelivery(platform, err)
	return err
}

func (s *Sender) send(ctx context.Context, platform, deviceToken, title, body, deepLink string) error {
	switch platform {
	case "fcm":
		return s.sendFCM(ctx, deviceToken, title, body, deepLink)
	case "apns":
		return s.sendAPNS(ctx, deviceToken, title, body, deepLink)
	default:
		return fmt.Errorf("unsupported push platform")
	}
}

func (s *Sender) recordDelivery(platform string, err error) {
	s.statsMu.Lock()
	defer s.statsMu.Unlock()
	stats := s.stats[platform]
	if stats == nil {
		stats = &DeliveryStats{}
		s.stats[platform] = stats
	}
	now := time.Now().UTC()
	stats.Attempts++
	stats.LastAttemptAt = &now
	if err != nil {
		stats.Failed++
		stats.LastStatus = "failed"
		return
	}
	stats.Delivered++
	stats.LastStatus = "delivered"
}

// DeliveryMetrics returns an immutable snapshot suitable for an admin metrics
// response. Values are process-local and reset when the API process restarts.
func (s *Sender) DeliveryMetrics() map[string]DeliveryStats {
	s.statsMu.Lock()
	defer s.statsMu.Unlock()
	out := make(map[string]DeliveryStats, len(s.stats))
	for platform, stats := range s.stats {
		copy := *stats
		if stats.LastAttemptAt != nil {
			timestamp := *stats.LastAttemptAt
			copy.LastAttemptAt = &timestamp
		}
		out[platform] = copy
	}
	return out
}

type serviceAccount struct {
	ProjectID   string `json:"project_id"`
	ClientEmail string `json:"client_email"`
	PrivateKey  string `json:"private_key"`
	TokenURI    string `json:"token_uri"`
}

func (s *Sender) account() (serviceAccount, error) {
	var raw []byte
	var err error
	if s.cfg.FCMServiceAccountJSON != "" {
		raw = []byte(s.cfg.FCMServiceAccountJSON)
	} else if s.cfg.FCMServiceAccountFile != "" {
		raw, err = os.ReadFile(s.cfg.FCMServiceAccountFile)
	} else {
		return serviceAccount{}, fmt.Errorf("FCM credentials are not configured")
	}
	if err != nil {
		return serviceAccount{}, err
	}
	var account serviceAccount
	if err = json.Unmarshal(raw, &account); err != nil {
		return account, fmt.Errorf("invalid FCM service account JSON")
	}
	if account.ProjectID == "" || account.ClientEmail == "" || account.PrivateKey == "" {
		return account, fmt.Errorf("incomplete FCM service account")
	}
	if account.TokenURI == "" {
		account.TokenURI = "https://oauth2.googleapis.com/token"
	}
	return account, nil
}
func b64(v []byte) string { return base64.RawURLEncoding.EncodeToString(v) }
func (s *Sender) googleAccessToken(ctx context.Context, a serviceAccount) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.fcmToken != "" && time.Until(s.fcmExpiry) > time.Minute {
		return s.fcmToken, nil
	}
	block, _ := pem.Decode([]byte(a.PrivateKey))
	if block == nil {
		return "", fmt.Errorf("invalid FCM private key")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return "", fmt.Errorf("invalid FCM private key")
	}
	key, ok := parsed.(*rsa.PrivateKey)
	if !ok {
		return "", fmt.Errorf("FCM private key must be RSA")
	}
	now := time.Now().Unix()
	header := b64([]byte(`{"alg":"RS256","typ":"JWT"}`))
	claims, _ := json.Marshal(map[string]any{"iss": a.ClientEmail, "scope": "https://www.googleapis.com/auth/firebase.messaging", "aud": a.TokenURI, "iat": now, "exp": now + 3600})
	unsigned := header + "." + b64(claims)
	hash := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, hash[:])
	if err != nil {
		return "", err
	}
	assertion := unsigned + "." + b64(sig)
	form := url.Values{"grant_type": {"urn:ietf:params:oauth:grant-type:jwt-bearer"}, "assertion": {assertion}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.TokenURI, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("Google OAuth returned HTTP %d", resp.StatusCode)
	}
	if err = json.NewDecoder(resp.Body).Decode(&out); err != nil || out.AccessToken == "" {
		return "", fmt.Errorf("Google OAuth token response invalid")
	}
	s.fcmToken = out.AccessToken
	s.fcmExpiry = time.Now().Add(time.Duration(out.ExpiresIn) * time.Second)
	return s.fcmToken, nil
}
func (s *Sender) sendFCM(ctx context.Context, token, title, body, deepLink string) error {
	a, err := s.account()
	if err != nil {
		return err
	}
	access, err := s.googleAccessToken(ctx, a)
	if err != nil {
		return err
	}
	payload := map[string]any{"message": map[string]any{"token": token, "notification": map[string]string{"title": title, "body": body}, "data": map[string]string{"deepLink": deepLink}}}
	raw, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://fcm.googleapis.com/v1/projects/"+url.PathEscape(a.ProjectID)+"/messages:send", bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+access)
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("FCM returned HTTP %d", resp.StatusCode)
	}
	return nil
}
func (s *Sender) sendAPNS(ctx context.Context, token, title, body, deepLink string) error {
	raw, err := os.ReadFile(s.cfg.APNSKeyFile)
	if err != nil {
		return err
	}
	block, _ := pem.Decode(raw)
	if block == nil {
		return fmt.Errorf("invalid APNs private key")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		parsed, err = x509.ParseECPrivateKey(block.Bytes)
	}
	if err != nil {
		return fmt.Errorf("invalid APNs private key")
	}
	key, ok := parsed.(*ecdsa.PrivateKey)
	if !ok || key.Curve != elliptic.P256() {
		return fmt.Errorf("APNs key must be P-256")
	}
	header, _ := json.Marshal(map[string]string{"alg": "ES256", "kid": s.cfg.APNSKeyID})
	claims, _ := json.Marshal(map[string]any{"iss": s.cfg.APNSTeamID, "iat": time.Now().Unix()})
	unsigned := b64(header) + "." + b64(claims)
	hash := sha256.Sum256([]byte(unsigned))
	rr, ss, err := ecdsa.Sign(rand.Reader, key, hash[:])
	if err != nil {
		return err
	}
	sig := make([]byte, 64)
	rr.FillBytes(sig[:32])
	ss.FillBytes(sig[32:])
	jwt := unsigned + "." + b64(sig)
	endpoint := "https://api.sandbox.push.apple.com"
	if s.cfg.APNSProduction {
		endpoint = "https://api.push.apple.com"
	}
	payload, _ := json.Marshal(map[string]any{"aps": map[string]any{"alert": map[string]string{"title": title, "body": body}, "sound": "default"}, "deepLink": deepLink})
	transport := &http2.Transport{}
	client := &http.Client{Transport: transport, Timeout: 8 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint+"/3/device/"+url.PathEscape(token), bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("authorization", "bearer "+jwt)
	req.Header.Set("apns-topic", s.cfg.APNSTopic)
	req.Header.Set("apns-push-type", "alert")
	req.Header.Set("apns-priority", "10")
	req.Header.Set("content-type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("APNs returned HTTP %d", resp.StatusCode)
	}
	return nil
}
