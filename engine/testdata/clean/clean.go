package clean

// T is a fixture type.
type T struct{ Field int }

// safe guards every dereference: no finding expected.
func safe(p *T) int {
	if p == nil {
		return 0
	}
	return p.Field
}
