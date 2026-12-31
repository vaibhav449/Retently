# Computer Networks — Layers, TCP, UDP and DNS

## The OSI model

The Open Systems Interconnection (OSI) model is a reference model published by the International Organization for Standardization in 1984. It divides a communication system into seven abstraction layers: Physical, Data Link, Network, Transport, Session, Presentation and Application. Each layer has well-defined functions, serves the layer above it, and is served by the layer below it. The model runs from transmitting raw bits over a medium at the bottom to the data of a distributed application at the top. The Internet protocol suite, TCP/IP, was developed at the same time with a similar but less rigid structure.

## TCP

The Transmission Control Protocol (TCP) is one of the main protocols of the Internet protocol suite. It provides reliable, ordered and error-checked delivery of a stream of bytes between applications on hosts communicating over an IP network. TCP sits in the transport layer. The web, email, remote administration and file transfer all rely on it, and TLS usually runs on top of it. Its reliability comes from retransmitting lost data and detecting errors, which adds latency.

## The three-way handshake

TCP is connection-oriented: before any data flows, the sender and receiver must set up a connection with agreed parameters. The server first listens for connection requests, which is called a passive open. The client then starts the three-way handshake, an active open: the client sends SYN, the server answers with SYN-ACK, and the client replies with ACK. Only after these three messages can data be sent in both directions.

## UDP

The User Datagram Protocol (UDP) is a connectionless transport protocol: messages, called datagrams, are sent without a handshake and without setting up a connection, and the sender does not keep track of what it has sent. UDP offers checksums for data integrity and port numbers for addressing, but it does not guarantee delivery, ordering or freedom from duplicates, and it gives the sender no feedback. Time-sensitive applications such as voice and video calls often prefer UDP, because dropping a late packet is better than waiting for it to be resent.

## TCP congestion control

TCP avoids overloading the network with congestion control. For each connection it keeps a congestion window, which limits how many unacknowledged packets may be in transit at once. The window grows step by step while data gets through and shrinks sharply when packets are lost, a scheme called additive increase, multiplicative decrease (AIMD). A new connection uses slow start to find a safe sending rate. Following the end-to-end principle, congestion control is done by the hosts at the ends of a connection, not by the network itself.

## DNS

The Domain Name System (DNS) is a hierarchical and distributed naming service for the Internet. Its main job is to translate easily remembered domain names, such as example.com, into the numerical IP addresses that network protocols need to find a computer. Responsibility is delegated: authoritative name servers are designated for each domain, and administrators can delegate subdomains to other servers. Because there is no single central database, DNS is distributed and fault-tolerant.

## Source

Adapted from English Wikipedia articles, CC BY-SA 4.0.
