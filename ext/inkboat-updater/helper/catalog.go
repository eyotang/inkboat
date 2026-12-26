package main

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"time"
)

// A metadata-only stdio session. Do not create a thread or send a user turn.
func codexCatalog(ctx context.Context, path string) []string {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	dir, err := os.MkdirTemp("", "inkboat-discover-")
	if err != nil {
		return nil
	}
	defer os.RemoveAll(dir)
	cmd := exec.CommandContext(ctx, path, "app-server", "--listen", "stdio://")
	cmd.Dir = dir
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil
	}
	if cmd.Start() != nil {
		return nil
	}
	defer func() { in.Close(); cancel(); cmd.Wait() }()
	send := json.NewEncoder(in)
	if send.Encode(map[string]any{"id": 1, "method": "initialize", "params": map[string]any{"clientInfo": map[string]string{"name": "inkboat", "version": "1.0.0"}}}) != nil {
		return nil
	}
	lines := bufio.NewScanner(io.LimitReader(out, 16<<20))
	lines.Buffer(nil, 12<<20)
	var ids []string
	seen := map[string]bool{}
	id := 1
	for lines.Scan() {
		var response struct {
			ID     int
			Error  any
			Result struct {
				Data []struct {
					ID, Model string
					Hidden    bool
				}
				NextCursor string
			}
		}
		if json.Unmarshal(lines.Bytes(), &response) != nil || response.ID != id {
			continue
		}
		if response.Error != nil {
			return nil
		}
		if id == 1 {
			if send.Encode(map[string]string{"method": "initialized"}) != nil {
				return nil
			}
		} else {
			for _, item := range response.Result.Data {
				model := item.Model
				if model == "" {
					model = item.ID
				}
				if !item.Hidden && safeID(model) && !seen[model] {
					ids = append(ids, model)
					seen[model] = true
				}
			}
			if response.Result.NextCursor == "" || id >= 9 {
				return ids
			}
		}
		id++
		params := map[string]any{"limit": 100, "includeHidden": false}
		if response.Result.NextCursor != "" {
			params["cursor"] = response.Result.NextCursor
		}
		if send.Encode(map[string]any{"id": id, "method": "model/list", "params": params}) != nil {
			return nil
		}
	}
	return nil
}
