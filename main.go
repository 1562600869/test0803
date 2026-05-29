package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"sort"
	"strings"
	"time"
)

const dataFile = "alert_rules.json"

var validSeverities = []string{"info", "warning", "critical", "page"}

type AlertRule struct {
	ID        int       `json:"id"`
	Name      string    `json:"name"`
	Metric    string    `json:"metric"`
	Threshold float64   `json:"threshold"`
	Duration  string    `json:"duration"`
	Severity  string    `json:"severity"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

func reorderFlagsFirst(args []string) []string {
	var flags, positional []string
	for i := 0; i < len(args); i++ {
		if strings.HasPrefix(args[i], "-") {
			flags = append(flags, args[i])
			if i+1 < len(args) && !strings.HasPrefix(args[i+1], "-") {
				if strings.Contains(args[i], "=") {
					continue
				}
				i++
				flags = append(flags, args[i])
			}
		} else {
			positional = append(positional, args[i])
		}
	}
	return append(flags, positional...)
}

func isValidSeverity(s string) bool {
	for _, v := range validSeverities {
		if v == s {
			return true
		}
	}
	return false
}

func loadRules() ([]AlertRule, error) {
	data, err := os.ReadFile(dataFile)
	if err != nil {
		if os.IsNotExist(err) {
			return []AlertRule{}, nil
		}
		return nil, fmt.Errorf("读取数据文件失败: %w", err)
	}
	var rules []AlertRule
	if len(data) == 0 {
		return []AlertRule{}, nil
	}
	if err := json.Unmarshal(data, &rules); err != nil {
		return nil, fmt.Errorf("解析数据文件失败: %w", err)
	}
	return rules, nil
}

func saveRules(rules []AlertRule) error {
	data, err := json.MarshalIndent(rules, "", "  ")
	if err != nil {
		return fmt.Errorf("序列化数据失败: %w", err)
	}
	return os.WriteFile(dataFile, data, 0644)
}

func nextID(rules []AlertRule) int {
	maxID := 0
	for _, r := range rules {
		if r.ID > maxID {
			maxID = r.ID
		}
	}
	return maxID + 1
}

func runAdd(args []string) {
	fs := flag.NewFlagSet("add", flag.ExitOnError)
	name := fs.String("name", "", "告警规则名称")
	metric := fs.String("metric", "", "监控指标名称")
	threshold := fs.Float64("threshold", 0, "告警阈值")
	duration := fs.String("duration", "", "持续时间 (如 5m, 10s)")
	severity := fs.String("severity", "", "严重程度 (info/warning/critical/page)")
	fs.Parse(args)

	if *name == "" || *metric == "" || *duration == "" || *severity == "" {
		fmt.Fprintln(os.Stderr, "错误: name, metric, duration, severity 均为必填项")
		fs.Usage()
		os.Exit(1)
	}
	severityStr := strings.ToLower(*severity)
	if !isValidSeverity(severityStr) {
		fmt.Fprintf(os.Stderr, "错误: severity 必须是 %s 之一\n", strings.Join(validSeverities, "/"))
		os.Exit(1)
	}
	if *threshold <= 0 || *threshold > 100 {
		fmt.Fprintln(os.Stderr, "错误: threshold 必须在 0 到 100 之间 (不含0)")
		os.Exit(1)
	}

	rules, err := loadRules()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	now := time.Now()
	rule := AlertRule{
		ID:        nextID(rules),
		Name:      *name,
		Metric:    *metric,
		Threshold: *threshold,
		Duration:  *duration,
		Severity:  severityStr,
		CreatedAt: now,
		UpdatedAt: now,
	}
	rules = append(rules, rule)

	if err := saveRules(rules); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	fmt.Printf("✓ 告警规则已添加 (ID: %d)\n", rule.ID)
	fmt.Printf("  名称: %s\n", rule.Name)
	fmt.Printf("  指标: %s\n", rule.Metric)
	fmt.Printf("  阈值: %.2f\n", rule.Threshold)
	fmt.Printf("  持续: %s\n", rule.Duration)
	fmt.Printf("  严重程度: %s\n", rule.Severity)
}

func runList(args []string) {
	fs := flag.NewFlagSet("list", flag.ExitOnError)
	severity := fs.String("severity", "", "按严重程度筛选 (info/warning/critical/page)")
	fs.Parse(args)

	rules, err := loadRules()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	severityStr := strings.ToLower(*severity)
	if *severity != "" && !isValidSeverity(severityStr) {
		fmt.Fprintf(os.Stderr, "错误: severity 必须是 %s 之一\n", strings.Join(validSeverities, "/"))
		os.Exit(1)
	}

	var filtered []AlertRule
	for _, r := range rules {
		if *severity == "" || r.Severity == severityStr {
			filtered = append(filtered, r)
		}
	}

	if len(filtered) == 0 {
		if *severity != "" {
			fmt.Printf("没有严重程度为 %s 的告警规则\n", severityStr)
		} else {
			fmt.Println("暂无告警规则")
		}
		return
	}

	sort.Slice(filtered, func(i, j int) bool {
		return filtered[i].ID < filtered[j].ID
	})

	fmt.Printf("%-4s  %-20s  %-20s  %-10s  %-8s  %-10s\n", "ID", "名称", "指标", "阈值", "持续", "严重程度")
	fmt.Println(strings.Repeat("-", 80))
	for _, r := range filtered {
		fmt.Printf("%-4d  %-20s  %-20s  %-10.2f  %-8s  %-10s\n",
			r.ID, truncate(r.Name, 20), truncate(r.Metric, 20), r.Threshold, r.Duration, r.Severity)
	}
	fmt.Printf("\n共 %d 条规则\n", len(filtered))
}

func runUpdateThreshold(args []string) {
	args = reorderFlagsFirst(args)
	fs := flag.NewFlagSet("update-threshold", flag.ExitOnError)
	threshold := fs.Float64("threshold", 0, "新的阈值")
	fs.Parse(args)

	remaining := fs.Args()
	if len(remaining) == 0 {
		fmt.Fprintln(os.Stderr, "错误: 请指定规则 ID")
		fmt.Fprintln(os.Stderr, "用法: update-threshold <ID> --threshold <值>")
		os.Exit(1)
	}

	var id int
	if _, err := fmt.Sscanf(remaining[0], "%d", &id); err != nil {
		fmt.Fprintln(os.Stderr, "错误: ID 必须是整数")
		os.Exit(1)
	}

	if *threshold <= 0 || *threshold > 100 {
		fmt.Fprintln(os.Stderr, "错误: threshold 必须在 0 到 100 之间 (不含0)")
		os.Exit(1)
	}

	rules, err := loadRules()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	found := false
	for i := range rules {
		if rules[i].ID == id {
			oldThreshold := rules[i].Threshold
			rules[i].Threshold = *threshold
			rules[i].UpdatedAt = time.Now()
			found = true
			fmt.Printf("✓ 规则 %d 阈值已更新: %.2f → %.2f\n", id, oldThreshold, *threshold)
			break
		}
	}

	if !found {
		fmt.Fprintf(os.Stderr, "错误: 未找到 ID 为 %d 的规则\n", id)
		os.Exit(1)
	}

	if err := saveRules(rules); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func runExport(args []string) {
	fs := flag.NewFlagSet("export", flag.ExitOnError)
	format := fs.String("format", "yaml", "导出格式 (yaml)")
	fs.Parse(args)

	if *format != "yaml" {
		fmt.Fprintln(os.Stderr, "错误: 目前仅支持 yaml 格式")
		os.Exit(1)
	}

	rules, err := loadRules()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	if len(rules) == 0 {
		fmt.Println("暂无告警规则可导出")
		return
	}

	var sb strings.Builder
	sb.WriteString("groups:\n")
	sb.WriteString("  - name: alert_rules\n")
	sb.WriteString("    rules:\n")

	for _, r := range rules {
		escapedName := yamlEscape(r.Name)
		escapedMetric := yamlEscape(r.Metric)
		exprValue := fmt.Sprintf("%s > %.2f", r.Metric, r.Threshold)
		escapedExpr := yamlEscape(exprValue)
		sb.WriteString(fmt.Sprintf("      - alert: %s\n", escapedName))
		sb.WriteString(fmt.Sprintf("        expr: %s\n", escapedExpr))
		sb.WriteString(fmt.Sprintf("        for: %s\n", r.Duration))
		sb.WriteString(fmt.Sprintf("        labels:\n"))
		sb.WriteString(fmt.Sprintf("          severity: %s\n", r.Severity))
		sb.WriteString(fmt.Sprintf("        annotations:\n"))
		sb.WriteString(fmt.Sprintf("          summary: %s 触发告警\n", escapedName))
		sb.WriteString(fmt.Sprintf("          description: %s 当前值超过阈值 %.2f，持续 %s\n", escapedMetric, r.Threshold, r.Duration))
	}

	outputFile := "alert_rules.yaml"
	if err := os.WriteFile(outputFile, []byte(sb.String()), 0644); err != nil {
		fmt.Fprintf(os.Stderr, "错误: 导出文件失败: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("✓ 已导出 %d 条规则到 %s\n", len(rules), outputFile)
}

func runStats(args []string) {
	fs := flag.NewFlagSet("stats", flag.ExitOnError)
	fs.Parse(args)

	rules, err := loadRules()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	counts := make(map[string]int)
	for _, s := range validSeverities {
		counts[s] = 0
	}
	for _, r := range rules {
		counts[r.Severity]++
	}

	total := len(rules)
	fmt.Println("告警规则统计")
	fmt.Println(strings.Repeat("-", 30))
	for _, s := range validSeverities {
		bar := strings.Repeat("█", counts[s])
		if counts[s] == 0 {
			bar = "░"
		}
		fmt.Printf("  %-10s  %3d  %s\n", s, counts[s], bar)
	}
	fmt.Println(strings.Repeat("-", 30))
	fmt.Printf("  %-10s  %3d\n", "合计", total)
}

func yamlEscape(s string) string {
	needsQuote := strings.ContainsAny(s, ":\"'#|>%{}[],&*?@`") || strings.Contains(s, "  ") || strings.HasPrefix(s, "-") || strings.HasPrefix(s, "!")
	if !needsQuote {
		return s
	}
	escaped := strings.ReplaceAll(s, "\"", "\\\"")
	escaped = strings.ReplaceAll(escaped, "\n", "\\n")
	return "\"" + escaped + "\""
}

func truncate(s string, maxLen int) string {
	runes := []rune(s)
	if len(runes) <= maxLen {
		return s
	}
	return string(runes[:maxLen-3]) + "..."
}

func printUsage() {
	fmt.Println("Prometheus 告警规则管理工具")
	fmt.Println()
	fmt.Println("用法:")
	fmt.Println("  alertctl add --name <名称> --metric <指标> --threshold <阈值> --duration <持续时间> --severity <严重程度>")
	fmt.Println("  alertctl list [--severity <严重程度>]")
	fmt.Println("  alertctl update-threshold <ID> --threshold <新阈值>")
	fmt.Println("  alertctl export --format yaml")
	fmt.Println("  alertctl stats")
	fmt.Println()
	fmt.Println("严重程度: info / warning / critical / page")
}

func main() {
	if len(os.Args) < 2 {
		printUsage()
		os.Exit(1)
	}

	subcmd := os.Args[1]
	subargs := os.Args[2:]

	switch subcmd {
	case "add":
		runAdd(subargs)
	case "list":
		runList(subargs)
	case "update-threshold":
		runUpdateThreshold(subargs)
	case "export":
		runExport(subargs)
	case "stats":
		runStats(subargs)
	case "help", "-h", "--help":
		printUsage()
	default:
		fmt.Fprintf(os.Stderr, "未知命令: %s\n\n", subcmd)
		printUsage()
		os.Exit(1)
	}
}
