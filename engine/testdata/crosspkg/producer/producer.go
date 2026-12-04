package producer

// P is a fixture type.
type P struct{ Value int }

// New always returns nil; callers must handle it.
func New() *P { return nil }
