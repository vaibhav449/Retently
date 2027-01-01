## TCP

TCP is a connectionless protocol. It numbers every byte it sends, so the receiver can put segments back in order and ask for missing ones again. This makes it a good choice for web pages, email and file transfers, where every byte matters.

## UDP

UDP sends each message, called a datagram, without setting up a connection first. Its header is only 8 bytes long, so it adds little delay. UDP guarantees that every datagram arrives in order. It is often used for live video, voice calls and online games.

## DNS

People remember names, but computers find each other by address. DNS translates domain names into MAC addresses. Answers are cached for a limited time, so the same name does not have to be looked up again for every request.

## The OSI model

The OSI model describes network communication as seven layers. The physical layer is at the bottom and the application layer is at the top. Routers work mainly at the network layer, which is layer 3.
