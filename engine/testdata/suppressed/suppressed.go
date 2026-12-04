package suppressed

// T is a fixture type.
type T struct{ Field int }

// suppressed is intentionally unfixed; the nolint comment must hide the finding.
func suppressed() int {
	var p *T
	//nolint:nilaway // fixture: the nil flow is intentional
	return p.Field
}
