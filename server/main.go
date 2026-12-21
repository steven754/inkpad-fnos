package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf8"
)

//go:embed dist
var frontend embed.FS

const base = "/app/inkpad"
const limit = 5 << 20

var volume = regexp.MustCompile("^/vol[0-9]+/")
var lock sync.RWMutex
var gateway = &http.Client{Timeout: 8 * time.Second, Transport: &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
	return (&net.Dialer{}).DialContext(ctx, "unix", "/var/run/trim_open_gateway_apiscope.socket")
}}}

type data = map[string]any
type access struct {
	Path               string
	Readable, Writable bool
}
type session struct {
	uid     int
	request func(string, data, any) error
}

func call(method string, p data, out any) error {
	b, _ := json.Marshal(data{"reqId": strconv.FormatInt(time.Now().UnixNano(), 10), "appName": "inkpad", "req": method, "data": p})
	req, _ := http.NewRequest("POST", "http://localhost/api/v1/trimapp", bytes.NewReader(b))
	req.Header.Set("Authorization", "Bearer "+os.Getenv("TRIM_API_TOKEN"))
	req.Header.Set("Content-Type", "application/json")
	r, e := gateway.Do(req)
	if e != nil {
		return errors.New("飞牛文件权限服务暂不可用")
	}
	defer r.Body.Close()
	var resp struct {
		Code *int
		Data json.RawMessage
	}
	if json.NewDecoder(io.LimitReader(r.Body, 8<<20)).Decode(&resp) != nil || resp.Code == nil {
		return errors.New("无法验证飞牛授权")
	}
	if *resp.Code != 0 {
		return fmt.Errorf("飞牛权限检查失败（%d），请重新授权", *resp.Code)
	}
	if string(resp.Data) == "null" {
		return nil
	}
	return json.Unmarshal(resp.Data, out)
}
func (s session) roots() ([]string, error) {
	var t struct{ Paths []string }
	e := s.request("trim.file.getUserAccessibleFolders", data{"uid": s.uid}, &t)
	out := []string{}
	for _, p := range t.Paths {
		if valid(filepath.Clean(p)) {
			out = append(out, filepath.Clean(p))
		}
	}
	return out, e
}
func valid(p string) bool {
	if !volume.MatchString(p) || filepath.Clean(p) != p || strings.ContainsAny(p, "\x00\r\n") || !utf8.ValidString(p) {
		return false
	}
	a := strings.Split(p, "/")
	return len(a) > 2 && a[2] != "" && !strings.HasPrefix(a[2], "@")
}
func permitted(roots []string, p string) bool {
	for _, r := range roots {
		if p == r || strings.HasPrefix(p, r+"/") {
			return true
		}
	}
	return false
}
func (s session) permissions(paths []string) (map[string]access, error) {
	m := map[string]access{}
	for i := 0; i < len(paths); i += 80 {
		var a []access
		if err := s.request("trim.file.checkUserACL", data{"uid": s.uid, "path": paths[i:min(i+80, len(paths))]}, &a); err != nil {
			return nil, err
		}
		for _, x := range a {
			m[x.Path] = x
		}
	}
	return m, nil
}

type input struct{ Op, Path, Content, Version string }
type row struct {
	Name string `json:"name"`
	Dir  bool   `json:"dir"`
	Size int64  `json:"size"`
}

func revision(b []byte) string { return fmt.Sprintf("%x", sha256.Sum256(b)) }
func checkText(b []byte) bool  { return len(b) <= limit && utf8.Valid(b) && bytes.IndexByte(b, 0) < 0 }

var denied = errors.New("当前文件夹未授权，请从「选择目录」添加，或检查飞牛读写权限")
var conflict = errors.New("磁盘内容已变化，请重新打开或另存为，原文件未覆盖")
var unsupported = errors.New("仅支持 5 MiB 以内的 UTF-8 文本，二进制和其他编码不会被改写")

func (s session) handle(q input) (any, error) {
	if q.Op == "roots" {
		return s.roots()
	}
	p := q.Path
	if !valid(p) {
		return nil, errors.New("请选择有效的飞牛路径")
	}
	if q.Op != "list" && q.Op != "read" && q.Op != "create" && q.Op != "save" {
		return nil, errors.New("未知操作")
	}
	isDir := q.Op == "list"
	target := p
	if q.Op == "create" {
		target = filepath.Dir(p)
	}
	if !valid(target) {
		return nil, denied
	}
	if isDir || q.Op == "create" {
		roots, err := s.roots()
		if err != nil {
			return nil, err
		}
		if !permitted(roots, target) {
			return nil, denied
		}
	}
	acl, err := s.permissions([]string{target})
	if err != nil {
		return nil, err
	}
	a := acl[target]
	if !a.Readable || ((q.Op == "create" || q.Op == "save") && !a.Writable) {
		return nil, denied
	}
	if q.Op == "read" || isDir {
		lock.RLock()
		defer lock.RUnlock()
	} else {
		lock.Lock()
		defer lock.Unlock()
	}
	dir := filepath.Dir(p)
	if isDir {
		dir = p
	}
	// Open one path component at a time without following links.
	root, err := openDir(dir)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	if isDir {
		return s.list(root, dir)
	}
	return edit(root, filepath.Base(p), q, a.Writable)
}
func openDir(dir string) (*os.File, error) {
	fd, e := syscall.Open("/", syscall.O_RDONLY|syscall.O_DIRECTORY|syscall.O_CLOEXEC, 0)
	if e != nil {
		return nil, e
	}
	for _, s := range strings.Split(strings.TrimPrefix(dir, "/"), "/") {
		if s == "" || s == "." || s == ".." {
			syscall.Close(fd)
			return nil, denied
		}
		next, err := openAt(fd, s, dirFlags, 0)
		syscall.Close(fd)
		if err != nil {
			return nil, err
		}
		fd = next
	}
	return os.NewFile(uintptr(fd), dir), nil
}
func (s session) list(root *os.File, dir string) (any, error) {
	fd, e := openAt(int(root.Fd()), ".", syscall.O_DIRECTORY|syscall.O_RDONLY, 0)
	if e != nil {
		return nil, e
	}
	f := os.NewFile(uintptr(fd), dir)
	defer f.Close()
	items, e := f.ReadDir(5001)
	if e != nil && e != io.EOF {
		return nil, e
	}
	if len(items) > 5000 {
		return nil, errors.New("目录超过 5000 项，请使用「打开文件」选择具体文件")
	}
	paths := []string{}
	meta := map[string]row{}
	for _, item := range items {
		if item.Type()&os.ModeSymlink != 0 || !utf8.ValidString(item.Name()) {
			continue
		}
		info, e := item.Info()
		if e != nil || (!info.Mode().IsRegular() && !info.IsDir()) {
			continue
		}
		p := filepath.Join(dir, item.Name())
		if !valid(p) {
			continue
		}
		paths = append(paths, p)
		meta[p] = row{info.Name(), info.IsDir(), info.Size()}
	}
	perms, e := s.permissions(paths)
	if e != nil {
		return nil, e
	}
	out := []row{}
	for _, p := range paths {
		if perms[p].Readable {
			out = append(out, meta[p])
		}
	}
	return out, nil
}
func edit(root *os.File, name string, q input, writable bool) (any, error) {
	if name == "." || name == ".." || name == "" || strings.ContainsAny(name, "/\x00\r\n") || len(name) > 255 {
		return nil, errors.New("文件名不合法或超过 255 字节")
	}
	content := []byte(q.Content)
	if !checkText(content) {
		return nil, unsupported
	}
	flags := syscall.O_RDONLY
	if q.Op == "save" {
		flags = syscall.O_RDWR
	}
	if q.Op == "create" {
		flags = syscall.O_WRONLY | syscall.O_CREAT | syscall.O_EXCL
	}
	fd, e := openAt(int(root.Fd()), name, flags|syscall.O_NONBLOCK, 0660)
	if errors.Is(e, syscall.EEXIST) {
		return nil, errors.New("该名称已存在，请更换文件名")
	}
	if e != nil {
		return nil, e
	}
	f := os.NewFile(uintptr(fd), name)
	defer f.Close()
	st, e := f.Stat()
	if e != nil || !st.Mode().IsRegular() {
		return nil, errors.New("仅允许普通文件")
	}
	if st.Size() > limit {
		return nil, unsupported
	}
	if q.Op != "create" {
		b, e := io.ReadAll(io.LimitReader(f, limit+1))
		if e != nil {
			return nil, e
		}
		if !checkText(b) {
			return nil, unsupported
		}
		if q.Op == "read" {
			return data{"content": string(b), "version": revision(b), "writable": writable}, nil
		}
		if revision(b) != q.Version {
			return nil, conflict
		}
		if st.Sys().(*syscall.Stat_t).Nlink != 1 {
			return nil, errors.New("多重硬链接文件请另存为")
		}
		if bytes.Equal(b, content) {
			return data{"version": q.Version}, nil
		}
		// Keep existing ownership, extended ACLs and inode. Restore original bytes if a write fails.
		if e = writeAll(f, content); e != nil {
			if err := writeAll(f, b); err != nil {
				return nil, errors.New("写入及回滚均失败，请保留编辑内容并另存为")
			}
			return nil, e
		}
	} else if e = writeAll(f, content); e != nil {
		return nil, e
	}
	return data{"version": revision(content)}, nil
}
func writeAll(f *os.File, b []byte) error {
	if _, e := f.WriteAt(b, 0); e != nil {
		return e
	}
	if e := f.Truncate(int64(len(b))); e != nil {
		return e
	}
	return f.Sync()
}
func routes(sfs fs.FS) http.Handler {
	static := http.FileServer(http.FS(sfs))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'")
		uid, err := strconv.Atoi(r.Header.Get("X-Trim-Userid"))
		if err != nil || uid <= 0 || uid > 2147483647 {
			http.Error(w, "请从飞牛桌面打开墨页", 401)
			return
		}
		r.URL.Path = strings.TrimPrefix(r.URL.Path, base)
		if r.URL.Path != "/api" {
			if r.URL.Path == "" || r.URL.Path == "/edit" || r.URL.Path == "/text" {
				r.URL.Path = "/"
			}
			static.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if r.Method != "POST" || r.Header.Get("X-Inkpad") != "1" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			w.WriteHeader(403)
			return
		}
		var q input
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 12<<20)).Decode(&q) != nil {
			http.Error(w, "请求过大或格式错误", 400)
			return
		}
		result, e := (session{uid, call}).handle(q)
		if e != nil {
			msg := e.Error()
			if errors.Is(e, fs.ErrPermission) {
				msg = "飞牛拒绝此操作，请确认文件授权及写权限"
			}
			if errors.Is(e, fs.ErrNotExist) {
				msg = "目标不存在，请刷新后重试"
			}
			if q.Op == "read" && (errors.Is(e, denied) || errors.Is(e, fs.ErrPermission)) {
				w.WriteHeader(http.StatusForbidden)
				json.NewEncoder(w).Encode(data{"code": "FILE_ACCESS", "error": "需要获得此文件的读取权限"})
				return
			}
			if errors.Is(e, conflict) {
				w.WriteHeader(409)
			} else {
				w.WriteHeader(422)
			}
			json.NewEncoder(w).Encode(data{"error": msg})
			return
		}
		json.NewEncoder(w).Encode(result)
	})
}
func main() {
	if os.Getenv("TRIM_API_TOKEN") == "" {
		log.Fatal("missing fnOS API token")
	}
	ui, _ := fs.Sub(frontend, "dist")
	name := "app.sock"
	if s, e := os.Lstat(name); e == nil && s.Mode()&os.ModeSocket != 0 {
		os.Remove(name)
	}
	l, e := net.Listen("unix", name)
	if e != nil {
		log.Fatal(e)
	}
	if e = os.Chmod(name, 0660); e != nil {
		log.Fatal(e)
	}
	srv := &http.Server{Handler: routes(ui), ReadHeaderTimeout: 8 * time.Second, ReadTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	done := make(chan os.Signal, 1)
	signal.Notify(done, syscall.SIGTERM, syscall.SIGINT)
	go func() {
		<-done
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		srv.Shutdown(ctx)
	}()
	if err := srv.Serve(l); err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
