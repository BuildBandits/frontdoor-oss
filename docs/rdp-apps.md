# RDP apps: signing certificate

An app in **RDP app** mode opens a program published on a Windows server
(RemoteApp). The user downloads a small `.rdp` file, and Windows opens it with
Remote Desktop Connection. Frontdoor signs that file at each download, so that
Windows can show the publisher and notice if the file was changed.

Frontdoor only hands out the file. Who can sign in to the server and run the
program is still decided on the Windows server.

## 1. Get a certificate

Use a certificate with an **RSA** key and the **Code Signing** purpose (extended
key usage), made for these files, not somebody's
personal one: whoever holds the key can publish `.rdp` files that your users
trust. An internal certification authority is enough if the users' computers
trust it.

Frontdoor reads two PEM files:

- the certificate, followed by the intermediate and root certificates;
- the private key, without a passphrase.

From a `.pfx` file:

```bash
openssl pkcs12 -in rdp-signing.pfx -nokeys -out rdp-signing.crt
openssl pkcs12 -in rdp-signing.pfx -nocerts -nodes -out rdp-signing.key
```

## 2. Give the files to Frontdoor

Keep them outside `/data`, which holds the database, and mount them read-only.
The container runs as the `frontdoor` user, which must be able to read them.
With Docker Compose, in `docker-compose.override.yml`:

```yaml
services:
  frontdoor:
    volumes:
      - ./secrets:/run/secrets/frontdoor:ro
```

and in `.env`:

```bash
RDP_SIGNING_CERT=/run/secrets/frontdoor/rdp-signing.crt
RDP_SIGNING_KEY=/run/secrets/frontdoor/rdp-signing.key
```

Restart Frontdoor. The **RDP app** mode now appears in the app editor. If it
does not, the owners find the reason in the notification center.

The files are not part of Frontdoor backups: keep your own copy.

## 3. Make Windows trust the publisher

Without this step Windows still opens the file, but shows an unknown publisher.
The users' computers must trust the authority that issued the certificate
(*Trusted Root Certification Authorities*). In a domain, distribute it with a
group policy.

Windows asks the user to confirm the connection and what to share. The choices
offered are the ones set on the app; everything else is off.

## Replace the certificate

Overwrite the two files. They are read at each download, so no restart is
needed. Replace both together: while they do not match, RDP apps cannot be
opened.

Owners are notified 30 days before the certificate expires. After that date
Frontdoor keeps signing with it, and Windows may show the publisher as unknown.

## When something is wrong

Frontdoor never hands out an unsigned file. If it cannot sign, the user sees an
error and the owners get a notification with the reason, without file paths or
contents. The check also runs at startup and every hour.
