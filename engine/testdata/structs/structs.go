package structs

type node struct {
	next *node
	val  int
}

// derefNilField initializes a struct and dereferences a field left at its zero value.
func derefNilField() int {
	n := &node{}
	return n.next.val
}
