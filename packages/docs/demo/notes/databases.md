# Databases — Design, Transactions and Queries

## Normalisation

Database normalisation is the process of structuring a relational database according to a series of normal forms, to reduce data redundancy and improve data integrity. Edgar F. Codd proposed it as part of his relational model. A table is in first normal form when every column holds a single, indivisible value. Second normal form also requires every non-key column to depend on the whole primary key. Third normal form further removes columns that depend on other non-key columns, which prevents update anomalies.

## ACID transactions

ACID stands for atomicity, consistency, isolation and durability: the properties of database transactions that keep data valid despite errors and power failures. A transfer of money between two bank accounts, which debits one account and credits the other, is a single transaction. Atomicity means either all of its changes happen or none do. Consistency means it moves the database from one valid state to another. Isolation means concurrent transactions do not see each other's partial work. Durability means a committed transaction survives a crash.

## ACID versus BASE

BASE stands for basically available, soft state and eventually consistent, and it is named as the opposite of ACID. ACID databases put consistency first: if any step of a transaction fails, the whole transaction fails. BASE databases put availability first: instead of failing, they let users read data that may be temporarily inconsistent, and the data becomes consistent later rather than immediately. Many large distributed NoSQL systems choose BASE so they keep answering when parts of the system are down.

## Indexes

A database index is a data structure that speeds up reading data from a table, at the cost of extra writes and storage space to keep the index up to date. With an index, the database can find rows without scanning every row of the table. An index is a copy of selected columns, organised for fast search, with a link back to each original row. Indexes support both quick lookups of single values and efficient access to records in sorted order, which is why B-tree indexes are so common.

## SQL joins

A join in SQL combines columns from one or more tables into a new result, matching rows on related fields. An inner join returns only rows that have a match in both tables. A left outer join returns every row of the left table, filling the right table's columns with NULL where there is no match; a right outer join does the same for the right table, and a full outer join keeps unmatched rows from both. A cross join returns every combination of rows from the two tables.

## Two-phase locking

Two-phase locking (2PL) is a pessimistic concurrency control method that guarantees conflict-serializability: concurrent transactions give the same result as some order of running them one at a time. Each transaction takes locks in two phases. In the expanding phase it acquires locks and releases none; in the shrinking phase it releases locks and acquires none. The basic protocol uses shared locks for reading and exclusive locks for writing. Because transactions can block each other while holding locks, two-phase locking can lead to deadlocks.

## Source

Adapted from English Wikipedia articles, CC BY-SA 4.0.
