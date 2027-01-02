// One Browser's private, session-only OpenVPN helper. The parent owns a pipe
// for its entire lifetime. The helper never modifies OS adapters or routes.
package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"strings"
	"time"

	openvpn "github.com/n0madic/go-openvpn"
	"github.com/n0madic/go-openvpn/pkg/netstack"
	"github.com/n0madic/go-openvpn/pkg/ovpn"
)

// Never accept profile references to local files or expose parser errors
// (which may contain the supplied credentials) outside this process.
func readProfile(in *bufio.Reader) (*openvpn.Config, string) {
	var parts [4][]byte
	for i := range parts {
		line, err := in.ReadSlice('\n')
		if err != nil {
			return nil, "PROFILE"
		}
		parts[i], err = base64.StdEncoding.DecodeString(strings.TrimSpace(string(line)))
		if err != nil || len(parts[i]) > 256*1024 || bytes.IndexByte(parts[i], 0) >= 0 {
			return nil, "PROFILE"
		}
	}
	if len(parts[1]) == 0 || len(parts[2]) == 0 {
		return nil, "LOGIN"
	}
	opt := &ovpn.ParseOptions{InlineOnly: true, Username: string(parts[1]), Password: string(parts[2]), AllRemotes: true}
	p, err := ovpn.Parse(bytes.NewReader(parts[0]), opt)
	if errors.Is(err, ovpn.ErrNoServerIdentity) && len(parts[3]) > 0 {
		opt.ServerNameOverride = string(parts[3])
		p, err = ovpn.Parse(bytes.NewReader(parts[0]), opt)
	}
	if errors.Is(err, ovpn.ErrNoServerIdentity) {
		return nil, "IDENTITY"
	}
	if err != nil || !p.AuthUserPass || p.Config.TLSConfig == nil {
		return nil, "PROFILE"
	}
	c := p.Config
	if c.TLSConfig.RootCAs == nil || c.TLSConfig.InsecureSkipVerify || c.TLSConfig.MinVersion < tls.VersionTLS12 {
		return nil, "PROFILE"
	}
	c.Username, c.Password = string(parts[1]), string(parts[2])
	c.HandshakeTimeout = 10 * time.Second
	return c, ""
}

type dialFunc func(context.Context, string, string) (net.Conn, error)

// Only the VPN server bootstrap can use the host resolver. Resolve each
// destination through the DNS server supplied by the VPN, inside the tunnel.
func tunnelDial(dial dialFunc, dns netip.Addr) dialFunc {
	resolver := &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
		return dial(ctx, network, net.JoinHostPort(dns.String(), "53"))
	}}
	return func(ctx context.Context, network, address string) (net.Conn, error) {
		ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		defer cancel()
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, err
		}
		ip, err := netip.ParseAddr(host)
		var ips []netip.Addr
		if err == nil {
			ips = []netip.Addr{ip}
		} else {
			ips, err = resolver.LookupNetIP(ctx, "ip4", strings.TrimSuffix(host, ".")+".")
			if err != nil {
				return nil, err
			}
		}
		for _, ip := range ips {
			if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.Zone() != "" {
				continue
			}
			conn, err := dial(ctx, "tcp", net.JoinHostPort(ip.String(), port))
			if err == nil {
				return conn, nil
			}
		}
		return nil, errors.New("tunnel destination unavailable")
	}
}

func stripHop(h http.Header) {
	for _, v := range h.Values("Connection") {
		for _, k := range strings.Split(v, ",") {
			h.Del(strings.TrimSpace(k))
		}
	}
	for _, k := range []string{"Connection", "Proxy-Authorization", "Proxy-Authenticate", "Proxy-Connection", "Keep-Alive", "TE", "Trailer", "Transfer-Encoding", "Upgrade"} {
		h.Del(k)
	}
}

// CONNECT only relays encrypted bytes. No certificate installation or
// inspection of site TLS. The only dialer available here is the VPN netstack.
func proxy(dial dialFunc) http.Handler {
	transport := &http.Transport{DialContext: dial, DisableCompression: true, IdleConnTimeout: 60 * time.Second, ResponseHeaderTimeout: 60 * time.Second}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodConnect {
			up, err := dial(r.Context(), "tcp", r.Host)
			if err != nil {
				w.WriteHeader(502)
				return
			}
			defer up.Close()
			client, rw, err := w.(http.Hijacker).Hijack()
			if err != nil {
				return
			}
			defer client.Close()
			if _, err = io.WriteString(client, "HTTP/1.1 200 Connection Established\r\n\r\n"); err != nil {
				return
			}
			go func() { io.Copy(up, rw.Reader); up.Close() }()
			io.Copy(client, up)
			return
		}
		if r.URL.Scheme != "http" || r.URL.Host == "" || r.URL.User != nil {
			w.WriteHeader(400)
			return
		}
		r.RequestURI = ""
		r.Host = r.URL.Host
		stripHop(r.Header)
		result, err := transport.RoundTrip(r)
		if err != nil {
			w.WriteHeader(502)
			return
		}
		defer result.Body.Close()
		stripHop(result.Header)
		for k, v := range result.Header {
			w.Header()[k] = v
		}
		w.WriteHeader(result.StatusCode)
		io.Copy(w, result.Body)
	})
}

func run() string {
	in := bufio.NewReaderSize(os.Stdin, 360*1024)
	config, problem := readProfile(in)
	if problem != "" {
		return problem
	}
	go func() { in.ReadByte(); os.Exit(0) }()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	client, err := openvpn.Dial(ctx, config)
	if err != nil {
		return "CONNECT"
	}
	defer client.Close()
	pushed := client.PushedOptions()
	if len(pushed.DNS) == 0 || !pushed.LocalIP.IsValid() {
		return "DNS"
	}
	stack, err := netstack.New(client)
	if err != nil {
		return "CONNECT"
	}
	defer stack.Close()
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return "LOCAL"
	}
	defer listener.Close()
	server := http.Server{Handler: proxy(tunnelDial(stack.DialContext, pushed.DNS[0])),
		ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 128 * 1024}
	go func() { <-client.Unrecoverable(); listener.Close() }()
	fmt.Println(listener.Addr().(*net.TCPAddr).Port)
	server.Serve(listener)
	return ""
}

func main() {
	log.SetOutput(io.Discard)
	if problem := run(); problem != "" {
		fmt.Println(problem)
		os.Exit(1)
	}
}
