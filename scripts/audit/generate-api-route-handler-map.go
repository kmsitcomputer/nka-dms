// Command generate-api-route-handler-map extracts Go Chi routes and their handlers.
// It is a static source inventory; it does not start the API or invoke handlers.
package main

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type route struct {
	Method        string `json:"method"`
	Path          string `json:"path"`
	RouteFunc     string `json:"routeFunction"`
	Handler       string `json:"handler"`
	HandlerSource string `json:"handlerSource"`
	RouteSource   string `json:"routeSource"`
}

type mount struct {
	Prefix    string
	RouteFunc string
	Source    string
}

type extractor struct {
	fset      *token.FileSet
	root      string
	functions map[string]*ast.FuncDecl
	routes    map[string][]route
}

func main() {
	root, err := filepath.Abs(filepath.Join("scripts", "audit", "..", ".."))
	fatal(err)
	e := &extractor{fset: token.NewFileSet(), root: root, functions: map[string]*ast.FuncDecl{}, routes: map[string][]route{}}
	files, err := filepath.Glob(filepath.Join(root, "apps", "api", "internal", "server", "*.go"))
	fatal(err)
	for _, filename := range files {
		file, err := parser.ParseFile(e.fset, filename, nil, parser.ParseComments)
		fatal(err)
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			e.functions[fn.Name.Name] = fn
			if strings.HasSuffix(fn.Name.Name, "Routes") {
				e.collectRouter(fn.Name.Name, fn.Body, "")
			}
		}
	}
	for name, routes := range e.routes {
		for i := range routes {
			if handlerFunc := e.functions[routes[i].Handler]; handlerFunc != nil {
				routes[i].HandlerSource = e.pos(handlerFunc.Pos())
			}
		}
		e.routes[name] = routes
	}
	server, err := parser.ParseFile(e.fset, filepath.Join(root, "apps", "api", "internal", "server", "server.go"), nil, parser.ParseComments)
	fatal(err)
	var mounts []mount
	ast.Inspect(server, func(node ast.Node) bool {
		call, ok := node.(*ast.CallExpr)
		if !ok || selectorName(call.Fun) != "Mount" || len(call.Args) < 2 {
			return true
		}
		prefix, ok := stringValue(call.Args[0])
		if !ok {
			return true
		}
		var routeFunc string
		ast.Inspect(call.Args[1], func(child ast.Node) bool {
			nested, ok := child.(*ast.CallExpr)
			if !ok {
				return true
			}
			name := selectorName(nested.Fun)
			if strings.HasSuffix(name, "Routes") {
				routeFunc = name
				return false
			}
			return true
		})
		if routeFunc != "" {
			mounts = append(mounts, mount{Prefix: prefix, RouteFunc: routeFunc, Source: e.pos(call.Pos())})
		}
		return true
	})

	var result []route
	for _, m := range mounts {
		for _, found := range e.routes[m.RouteFunc] {
			full := joinPath(m.Prefix, found.Path)
			found.Path = "/api/v1" + full
			found.RouteSource = m.Source + " -> " + found.RouteSource
			result = append(result, found)
		}
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	fatal(enc.Encode(map[string]any{"routeCount": len(result), "routes": result}))
}

func (e *extractor) collectRouter(name string, body *ast.BlockStmt, prefix string) {
	for _, stmt := range body.List {
		ast.Inspect(stmt, func(node ast.Node) bool {
			call, ok := node.(*ast.CallExpr)
			if !ok {
				return true
			}
			method := selectorName(call.Fun)
			if method == "Route" && len(call.Args) >= 2 {
				part, partOK := stringValue(call.Args[0])
				callback, cbOK := call.Args[1].(*ast.FuncLit)
				if partOK && cbOK {
					e.collectRouter(name, callback.Body, joinPath(prefix, part))
				}
				return false
			}
			if methodToHTTP(method) != "" && len(call.Args) >= 2 {
				part, pathOK := stringValue(call.Args[0])
				handler := handlerName(call.Args[1])
				if pathOK && handler != "" {
					r := route{Method: methodToHTTP(method), Path: joinPath(prefix, part), RouteFunc: name, Handler: handler, RouteSource: e.pos(call.Pos())}
					if handlerFunc := e.functions[handler]; handlerFunc != nil {
						r.HandlerSource = e.pos(handlerFunc.Pos())
					}
					e.routes[name] = append(e.routes[name], r)
				}
				return false
			}
			return true
		})
	}
}

func selectorName(expr ast.Expr) string {
	switch value := expr.(type) {
	case *ast.SelectorExpr:
		return value.Sel.Name
	case *ast.Ident:
		return value.Name
	default:
		return ""
	}
}

func methodToHTTP(method string) string {
	switch method {
	case "Get":
		return "GET"
	case "Post":
		return "POST"
	case "Put":
		return "PUT"
	case "Patch":
		return "PATCH"
	case "Delete":
		return "DELETE"
	case "Head":
		return "HEAD"
	case "Options":
		return "OPTIONS"
	default:
		return ""
	}
}

func stringValue(expr ast.Expr) (string, bool) {
	literal, ok := expr.(*ast.BasicLit)
	if !ok || literal.Kind != token.STRING {
		return "", false
	}
	value, err := strconv.Unquote(literal.Value)
	return value, err == nil
}

func handlerName(expr ast.Expr) string {
	switch value := expr.(type) {
	case *ast.SelectorExpr:
		return value.Sel.Name
	case *ast.CallExpr:
		return selectorName(value.Fun)
	default:
		return ""
	}
}

func joinPath(prefix, part string) string {
	if part == "/" || part == "" {
		if prefix == "" {
			return "/"
		}
		return prefix
	}
	return "/" + strings.Trim(strings.TrimSuffix(prefix, "/")+"/"+strings.TrimPrefix(part, "/"), "/")
}

func (e *extractor) pos(pos token.Pos) string {
	p := e.fset.Position(pos)
	rel, _ := filepath.Rel(e.root, p.Filename)
	return fmt.Sprintf("%s:%d", filepath.ToSlash(rel), p.Line)
}

func fatal(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
