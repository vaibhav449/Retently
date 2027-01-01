# Algorithms and Data Structures — The Essentials

## Big O notation

Big O notation describes how an algorithm's running time or memory use grows as its input gets larger. It gives an upper bound on the growth rate and ignores constant factors, so an algorithm that takes 3n + 5 steps is O(n). Functions with the same asymptotic growth share the same Big O class. The letter O stands for "Ordnung", German for order of approximation; the notation was introduced by Paul Bachmann in 1894 and extended by Edmund Landau.

## Hash tables

A hash table implements an associative array, also called a dictionary or map: a structure that maps keys to values. A hash function turns each key into an index into an array of buckets, where the value is stored. To look up a key, the table hashes it and goes straight to the matching bucket. In a well-sized hash table, the average time for a lookup, insertion or deletion stays constant no matter how many elements are stored. Hashing trades memory for time.

## Hash collisions

A collision happens when the hash function gives the same index for two different keys, and most hash functions are imperfect, so collisions must be handled. Separate chaining stores all the entries that land in one bucket in a linked list. Open addressing instead searches for the next free slot in the array, following a fixed probing sequence. Collisions are why the worst case for a hash table lookup is slower than the average case.

## Binary search trees

A binary search tree (BST) is a rooted binary tree in which each node's key is greater than every key in its left subtree and smaller than every key in its right subtree. Each comparison skips about half of the remaining tree, so search, insertion and deletion take O(log n) time on average for n nodes. The cost depends on the tree's height: inserting keys in sorted order produces a degenerate tree that behaves like a linked list, with O(n) operations. Self-balancing variants guarantee good worst-case performance.

## Quicksort

Quicksort is a fast, general-purpose sorting algorithm developed by Tony Hoare in 1959. It is a divide-and-conquer algorithm: it picks a pivot element, partitions the other elements into those smaller and those larger than the pivot, and then sorts the two parts recursively. It can sort in place, using little extra memory. On average it makes O(n log n) comparisons to sort n items, but in the worst case, for example with consistently bad pivots, it makes O(n²). Most implementations are not stable: equal items may change their relative order.

## Dijkstra's algorithm

Dijkstra's algorithm finds the shortest paths from one source node to every other node in a weighted graph whose edge weights are not negative, such as a road network where weights are distances. Edsger Dijkstra conceived it in 1956. It repeatedly picks the unvisited node with the smallest known distance, using a min-priority queue, and updates the distances of its neighbours. Network routing protocols such as OSPF use it. With a Fibonacci heap it runs in O(|E| + |V| log |V|) time, for E edges and V nodes.

## Dynamic programming

Dynamic programming is a method for solving a complex problem by breaking it into simpler subproblems, solving each subproblem once, and reusing the answers. Richard Bellman developed it in the 1950s. It applies when a problem has optimal substructure, meaning an optimal solution can be built from optimal solutions of its subproblems, and when the same subproblems recur, so storing their answers avoids repeated work. Computing Fibonacci numbers by remembering earlier values, instead of recomputing them, is a simple example.

## Source

Adapted from English Wikipedia articles, CC BY-SA 4.0.
