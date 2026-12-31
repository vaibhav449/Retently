# Operating Systems — Processes, Scheduling and Memory

## Processes

A process is a program in execution. A program is a passive set of instructions stored in a file on disk; a process is the running instance of those instructions after they are loaded into memory, together with its assigned resources, access permissions and the data structures the operating system uses to control it. One program can give rise to several processes: opening two windows of the same application usually starts two processes. A process may contain several threads that execute instructions concurrently.

## Multitasking and preemption

Multitasking lets many processes share one CPU. Each CPU core runs a single process at any instant, but the operating system switches between processes so quickly that they appear to run at the same time. Taking the CPU away from a running process before it finishes is called preemption. Switches happen when a process waits for input or output, when it voluntarily yields the CPU, on hardware interrupts, or when the operating system decides its time is up.

## Scheduling

Scheduling is the assignment of resources, such as processors or network links, to tasks, such as processes, threads or data flows. The component that makes these decisions is the scheduler. A scheduler is usually designed to keep every resource busy, to let many users share the system fairly, or to meet a target quality of service. Scheduling is what makes multitasking possible on a computer with a single CPU.

## Deadlock

A deadlock is a situation in which no member of a group can proceed because each one waits for another member to act, most often to release a lock. In an operating system, a process enters a waiting state because a resource it requested is held by another waiting process, which in turn waits for a resource held by a third. Four conditions must hold together for a deadlock: mutual exclusion, hold and wait, no preemption, and circular wait. Removing any one of them prevents deadlock.

## Semaphores

A semaphore is a synchronization tool that controls access to a shared resource by several threads or processes. It can be thought of as a count of how many units of a resource are free, with operations that safely decrease the count when a unit is taken, increase it when a unit is returned, and make a caller wait when no unit is available. A counting semaphore allows any count; a binary semaphore takes only the values 0 and 1 and is used as a lock. Edsger Dijkstra invented the semaphore in the early 1960s.

## Paging

Paging is a memory management scheme that adds a level of indirection between the logical addresses a program uses and the physical addresses in RAM. Memory is divided into fixed-size blocks called pages, and a program's pages can be placed in any free page frames, so its physical memory does not need to be contiguous. This avoids external fragmentation. Address translation is done in hardware by the memory management unit (MMU). Combined with storing pages on disk, paging lets programs use more memory than the machine physically has, which is called virtual memory.

## Thrashing

Thrashing happens when a system with paging has too little real memory for the work it is doing. The pages a program uses most at a given time are its working set. While the working sets of all running programs fit in the available page frames, page faults are rare and cheap. Once their total grows past a critical point, page faults rise sharply and the computer spends most of its time moving pages between memory and disk instead of doing useful work, so performance collapses until some programs are closed.

## Source

Adapted from English Wikipedia articles, CC BY-SA 4.0.
