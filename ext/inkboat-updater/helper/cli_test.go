package main

import (
	"context"
	"reflect"
	"testing"
)

func TestCatalog(t *testing.T) {
	for _, tc := range []struct {
		provider, source string
		want             []string
	}{
		{"codexcli", `{"models":[{"slug":"a","visibility":"list"},{"slug":"hidden","visibility":"hide"},{"slug":"a","visibility":"list"},{"slug":"--bad","visibility":"list"}]}`, []string{"a"}},
		{"claudecli", `{"type":"control_response","response":{"response":{"models":[{"value":"sonnet"},{"value":"opus"}]}}}`, []string{"sonnet", "opus"}},
		{"cursorcli", "Available models\n\x1b[36mauto\x1b[0m - Auto (default)\ncomposer-2.5 - Composer\n--bad - Nope\n", []string{"auto", "composer-2.5"}},
	} {
		if got := catalog(tc.provider, tc.source); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%s got %v", tc.provider, got)
		}
	}
}
func TestCliRejectsInjectedCommands(t *testing.T) {
	for _, v := range []string{"--flag", "$(cmd)", "a b", "id\nfoo", "/bad/path", "https://host", ""} {
		if safeID(v) {
			t.Fatalf("accepted %q", v)
		}
	}
	if completeCLI(context.Background(), cliRequest{"sh", "model", "text"}).Status != "failed" {
		t.Fatal("unrecognized provider")
	}
}
