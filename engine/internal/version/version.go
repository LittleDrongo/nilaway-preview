// Package version reports the versions this binary was built with.
package version

import "runtime/debug"

// Engine is the nilawayd version. Bump it when the protocol or the CLI changes.
const Engine = "0.1.0"

// Nilaway returns the version of go.uber.org/nilaway the binary was built with.
func Nilaway() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "unknown"
	}
	for _, dep := range info.Deps {
		if dep.Path != "go.uber.org/nilaway" {
			continue
		}
		if dep.Replace != nil {
			return dep.Replace.Version
		}
		return dep.Version
	}
	return "unknown"
}
