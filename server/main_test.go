package main

import (
	"errors"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

func TestGuards(t *testing.T) {
	for _, x := range []string{"/etc/passwd", "/vol1/@appdata/app", "/vol1/1000/../secret", "/vol1//x", "/vol1/"} {
		if valid(x) {
			t.Fatal(x)
		}
	}
	if permitted([]string{"/vol1/1000/dir"}, "/vol1/1000/dir2/a") {
		t.Fatal("sibling")
	}
	for _, b := range [][]byte{{1, 0, 2}, {255}, {0x80}} {
		if checkText(b) {
			t.Fatal("binary")
		}
	}
	s := session{1122, func(method string, p data, out any) error {
		if p["uid"] != 1122 {
			t.Fatal("wrong uid")
		}
		if method != "trim.file.checkUserACL" {
			t.Fatal(method)
		}
		return nil
	}}
	if _, e := s.handle(input{Op: "read", Path: "/vol1/private.txt"}); !errors.Is(e, denied) {
		t.Fatal("ACL")
	}
	h := routes(fstest.MapFS{})
	r := httptest.NewRequest("POST", "/app/inkpad/api", strings.NewReader("{}"))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 401 {
		t.Fatal("identity")
	}
	r.Header.Set("X-Trim-Userid", "1000")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal("CSRF")
	}
}
func TestEditing(t *testing.T) {
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	root, e := openDir(dir)
	if e != nil {
		t.Fatal(e)
	}
	defer root.Close()
	v := input{Op: "create", Content: "hello"}
	name := "测试.xyz"
	if _, e = edit(root, name, v, true); e != nil {
		t.Fatal(e)
	}
	if _, e = edit(root, name, input{Op: "create"}, true); e == nil {
		t.Fatal("overwrite")
	}
	v.Op = "save"
	v.Content = "ok"
	if _, e = edit(root, name, v, true); !errors.Is(e, conflict) {
		t.Fatal("stale version")
	}
	v.Version = revision([]byte("hello"))
	if _, e = edit(root, name, v, true); e != nil {
		t.Fatal(e)
	}
	b, e := os.ReadFile(dir + "/" + name)
	if e != nil || string(b) != "ok" {
		t.Fatal("saved bytes")
	}
	if e = os.Symlink(name, dir+"/link"); e != nil {
		t.Fatal(e)
	}
	if _, e = edit(root, "link", input{Op: "read"}, true); e == nil {
		t.Fatal("symlink")
	}
	if _, e = edit(root, "../other", input{Op: "read"}, true); e == nil {
		t.Fatal("traversal")
	}
}
