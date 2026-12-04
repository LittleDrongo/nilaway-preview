package consumer

import "example.com/fixture/crosspkg/producer"

// Use dereferences a possibly nil result that comes from another package.
func Use() int {
	return producer.New().Value
}
