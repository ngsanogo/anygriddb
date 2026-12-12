# 0199 — A declared proxy may forward in clear

- Status: Accepted
- Date: 2026-12-12
- Amends: [0029](0029-https-only.md)

## Context

The instance serves HTTPS only (ADR 0029). Most people who host a service
themselves already run a reverse proxy, with the certificate browsers
trust, on the same machine or in the same Compose project. It had to
forward to the instance over HTTPS, to a certificate signed by an
authority it does not know. Installing that authority in the proxy is one
more step, and the step commonly taken is to turn the verification off:
the traffic is then encrypted to whoever answers, and a setting that
checks nothing is in place for good.

ADR 0029 rejected "plain HTTP behind a trusted proxy flag", because it
leaves a clear listener for anyone who reaches the port directly.

## Decision

- **HTTPS stays the default, and is always served.** Nothing changes for an
  instance that sets nothing.
- **`ANYGRIDDB_PROXY_ALLOW_PLAINTEXT=true` lets a declared proxy forward in
  clear**, over HTTP/1.1, to the same port. It needs
  `ANYGRIDDB_TRUSTED_PROXIES`, and the start is refused without it.
- **Two things are asked of every request in clear:**
  - its connection comes from an address `ANYGRIDDB_TRUSTED_PROXIES` holds,
    on this machine (loopback) or a private network (RFC 1918, RFC 4193).
    A proxy declared by a public address is trusted for its clients'
    addresses, as before, and never served in clear;
  - it says people asked it over HTTPS: `X-Forwarded-Proto: https`, that
    word alone (for a socket, `wss` as well, which some proxies say).
- **Anything else in clear is answered as before:** a redirect to HTTPS, no
  page, no cookie, no data. Someone who types the port's own address from a
  machine that the declared range holds is sent to HTTPS like anyone.
- **What is served in clear goes through the same listener:** the same
  routes, limits, clocks and checks of a request's origin. Cookies stay
  `Secure` and `PUBLIC_URL` stays HTTPS: both are the browser's matter,
  and the browser speaks HTTPS to the proxy.
- **It is shown as what it is, a requirement relaxed** (ADR 0140): a warning
  at each start, and a line in Administration › Security › Relaxed
  requirements. It is the operator's, in the environment: an administrator
  behind a proxy that cannot reach the instance could not turn it on.
- **A proxy that is redirected is told to the log, once,** with the address
  it came from: its address is not declared, or it does not send the
  header. Seen from a browser, both are a page that redirects for ever.

## Consequences

- A proxy on the same machine or the same Compose network works with no
  certificate to install, and no verification to turn off.
- Whoever can read the network between the proxy and the instance reads
  passwords, sessions and rows. On the loopback or a Compose network, that
  is someone who already holds the machine. Across a local network it is
  not: the guide says to keep HTTPS there.
- Whoever can connect from a declared address can speak in clear, and could
  already choose the client address the instance sees. They harm their own
  connection alone.

## Rejected

- **A second port for plain HTTP.** One more port to publish by mistake,
  which serves everything to whoever reaches it.
- **Serving in clear any request from a declared address.** With a range
  such as `192.168.0.0/16` declared, every browser of the network would be
  served a sign-in page in clear.
- **A choice in Administration.** It is needed before anyone can sign in.
- **Refusing to start when a declared address is public.** A chain of
  proxies declares the outer ones for their clients' addresses, and only
  the nearest one connects.
