/*
 * weevils' launcher on a Mac: what macOS sees as « weevils » in its permission prompts, the same program for years.
 *
 * macOS gives a permission (Documents, Music…) to the program at the head of a process tree, launchd's job: everything
 * weevils starts (node, tmux, every agent and its commands) asks under that program's name and identity. Until
 * 2026-12-04 that program was a copy of node named weevils: its identity (an ad-hoc signature, Homebrew's) changed at
 * every node upgrade, so each upgrade asked everything again. This launcher is built once on the Mac
 * (server/weevilsd, cc), never changes when node does, and stays the head of the tree: node runs as its child, not in
 * its place. A permission given to weevils is asked at most once.
 *
 *   weevils <program> [args…]   runs the program, passes it the signals launchd sends, ends with its exit status.
 *
 * Its child learns its pid (WEEVILS_LAUNCHER_PID) and leaves if the launcher is ever killed outright (server/index.ts),
 * so a new start never finds the old server still holding the port.
 *
 * KEEP THIS FILE UNCHANGED unless it must change: a new build is a new identity for macOS, and every permission is
 * asked again once.
 */
#include <errno.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;
static volatile pid_t child = 0;
static const int passed[] = {SIGTERM, SIGINT, SIGHUP, SIGQUIT, SIGUSR1, SIGUSR2};
#define NPASSED ((int)(sizeof passed / sizeof passed[0]))

static void pass(int sig) {
  if (child > 0) kill(child, sig);
}

int main(int argc, char **argv) {
  if (argc < 2) {
    fprintf(stderr, "usage: weevils <program> [args...]\n");
    return 64;
  }
  char pid[32];
  snprintf(pid, sizeof pid, "%d", (int)getpid());
  setenv("WEEVILS_LAUNCHER_PID", pid, 1);

  /* Signals held until the child is known, then passed on; the child starts with the default ones. */
  sigset_t held, before, none;
  sigemptyset(&held);
  sigemptyset(&none);
  for (int i = 0; i < NPASSED; i++) sigaddset(&held, passed[i]);
  sigprocmask(SIG_BLOCK, &held, &before);
  struct sigaction sa;
  memset(&sa, 0, sizeof sa);
  sa.sa_handler = pass;
  sigemptyset(&sa.sa_mask);
  sa.sa_flags = SA_RESTART;
  for (int i = 0; i < NPASSED; i++) sigaction(passed[i], &sa, NULL);

  posix_spawnattr_t attr;
  posix_spawnattr_init(&attr);
  posix_spawnattr_setsigmask(&attr, &none);
  posix_spawnattr_setsigdefault(&attr, &held);
  posix_spawnattr_setflags(&attr, POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF);
  pid_t pid_child;
  int rc = posix_spawn(&pid_child, argv[1], NULL, &attr, argv + 1, environ);
  posix_spawnattr_destroy(&attr);
  if (rc != 0) {
    /* Not startable as a child: run it in place (the prompts then name it, but weevils runs). */
    sigprocmask(SIG_SETMASK, &before, NULL);
    unsetenv("WEEVILS_LAUNCHER_PID");
    execv(argv[1], argv + 1);
    fprintf(stderr, "weevils: cannot start %s: %s\n", argv[1], strerror(rc));
    return 127;
  }
  child = pid_child;
  sigprocmask(SIG_SETMASK, &before, NULL);

  int status = 0;
  for (;;) {
    pid_t w = waitpid(pid_child, &status, 0);
    if (w == pid_child) break;
    if (w < 0 && errno != EINTR) return 1;
  }
  if (WIFEXITED(status)) return WEXITSTATUS(status);
  if (WIFSIGNALED(status)) {
    int s = WTERMSIG(status);
    signal(s, SIG_DFL);
    raise(s);
    return 128 + s;
  }
  return 1;
}
