package main

import "golang.org/x/sys/unix"

const dirFlags = unix.O_RDONLY | unix.O_DIRECTORY

func openAt(fd int, n string, flags int, mode uint32) (int, error) {
	return unix.Openat(fd, n, flags|unix.O_NOFOLLOW|unix.O_CLOEXEC, mode)
}
