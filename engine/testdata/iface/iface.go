package iface

// I is a fixture interface.
type I interface{ M() int }

// nilInterface calls a method on a nil interface value.
func nilInterface() int {
	var i I
	return i.M()
}
