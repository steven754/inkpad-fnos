package main

import "syscall"

const dirFlags = 0x200000 | syscall.O_DIRECTORY // O_PATH
func openAt(fd int, n string, flags int, mode uint32) (int, error) {
	return syscall.Openat(fd, n, flags|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, mode)
}
