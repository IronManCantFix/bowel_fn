//go:build unix

package main

import (
	"log"
	"os"
	"syscall"
)

func execSelfReplace(exe string) {
	if err := syscall.Exec(exe, os.Args, os.Environ()); err != nil {
		log.Printf("update: syscall.Exec %s failed: %v", exe, err)
	}
}
