package main

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/pem"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
)

func input(profile, hostname string) *bufio.Reader {
	lines := ""
	for _, part := range []string{profile, "sample", "only-for-test", hostname} {
		lines += base64.StdEncoding.EncodeToString([]byte(part)) + "\n"
	}
	return bufio.NewReader(strings.NewReader(lines))
}

func TestProfile(t *testing.T) {
	local := httptest.NewTLSServer(http.NotFoundHandler())
	defer local.Close()
	cert := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: local.Certificate().Raw})
	profile := "client\ndev tun\nproto udp\nremote 192.0.2.1 1194\nremote-cert-tls server\nauth-user-pass\n<ca>\n" + string(cert) + "</ca>\n"
	profile += "<tls-crypt>\n-----BEGIN OpenVPN Static key V1-----\n" + strings.Repeat(strings.Repeat("aa", 16)+"\n", 16) + "-----END OpenVPN Static key V1-----\n</tls-crypt>\n"
	if _, err := readProfile(input(profile, "")); err != "IDENTITY" {
		t.Fatal("IP-only profile must provide an identity", err)
	}
	c, err := readProfile(input(profile, "vpn.example.org"))
	if err != "" || c.TLSConfig.ServerName != "vpn.example.org" || c.TLSConfig.InsecureSkipVerify || c.Username != "sample" {
		t.Fatal("inline profile", err)
	}
	for _, external := range []string{"ca other.crt", "auth-user-pass other.txt", "key other.key", "tls-crypt secret.key"} {
		if _, err := readProfile(input(profile+external+"\n", "vpn.example.org")); err != "PROFILE" {
			t.Fatal("accepted external reference", external)
		}
	}
}

func TestNoDirectDial(t *testing.T) {
	dials := 0
	dial := tunnelDial(func(ctx context.Context, network, address string) (net.Conn, error) {
		dials++
		if address != "10.8.0.1:53" {
			t.Fatal("unexpected route", address)
		}
		return nil, io.EOF
	}, netip.MustParseAddr("10.8.0.1"))
	for _, target := range []string{"127.0.0.1:80", "10.1.2.3:80", "[::1]:443"} {
		if _, err := dial(context.Background(), "tcp", target); err == nil {
			t.Fatal("local address accepted")
		}
	}
	if dials != 0 {
		t.Fatal("dialed local address")
	}
	if _, err := dial(context.Background(), "tcp", "one.example.invalid:443"); err == nil || dials == 0 {
		t.Fatal("failed DNS must not fall back")
	}
}

func TestProxy(t *testing.T) {
	dial := func(ctx context.Context, network, address string) (net.Conn, error) {
		if address != "unit.test:80" && address != "unit.test:443" {
			return nil, io.EOF
		}
		client, server := net.Pipe()
		go func() {
			defer server.Close()
			if address == "unit.test:443" {
				io.Copy(server, server)
				return
			}
			req, err := http.ReadRequest(bufio.NewReader(server))
			if err != nil || req.Header.Get("Proxy-Authorization") != "" {
				t.Error("leaked proxy headers or invalid request")
				return
			}
			io.WriteString(server, "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok")
		}()
		return client, nil
	}
	handler := proxy(dial)
	request := httptest.NewRequest("GET", "http://unit.test/", nil)
	request.Header.Set("Proxy-Authorization", "test")
	result := httptest.NewRecorder()
	handler.ServeHTTP(result, request)
	if result.Code != 200 || result.Body.String() != "ok" {
		t.Fatal("plain HTTP path failed")
	}
	testServer := httptest.NewServer(handler)
	defer testServer.Close()
	conn, err := net.Dial("tcp", testServer.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	io.WriteString(conn, "CONNECT unit.test:443 HTTP/1.1\r\nHost: unit.test:443\r\n\r\nping")
	buf := bufio.NewReader(conn)
	response, err := http.ReadResponse(buf, nil)
	if err != nil || response.StatusCode != 200 {
		t.Fatal("CONNECT failed", err)
	}
	echo := make([]byte, 4)
	if _, err := io.ReadFull(buf, echo); err != nil || string(echo) != "ping" {
		t.Fatal("tunnel did not relay")
	}
}
