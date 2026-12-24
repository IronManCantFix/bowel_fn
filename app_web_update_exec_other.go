//go:build !unix

package main

import "log"

func execSelfReplace(exe string) {
	log.Printf("update: replaced %s; restart process manually on this platform", exe)
}
