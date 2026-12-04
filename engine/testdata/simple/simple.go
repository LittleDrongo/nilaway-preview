package simple

// T is a fixture type.
type T struct{ Field int }

// unassigned dereferences a pointer that is only assigned on one branch.
func unassigned(cond bool) int {
	var p *T
	if cond {
		p = &T{}
	}
	return p.Field
}

// guarded checks for nil before dereferencing: no finding expected.
func guarded(cond bool) int {
	var p *T
	if cond {
		p = &T{}
	}

	if p == nil {
		return 0
	}
	return p.Field
}
