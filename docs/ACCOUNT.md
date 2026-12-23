# Account and sync

The Seanime account is optional. Without one, the app works on its own and never contacts the account server. With one, your phones and tablets stay the same, and you can pause an episode on the phone and continue on the tablet.

## What is synced

| Synced | Stays on each device |
|---|---|
| Settings, watch positions, history, playlists | Downloads |
| Extensions and their settings | A device's own keys |
| Profile picture | Your own banner photo |
| Media server settings | The media server's sign-in token |
| Saved keys: AniList token, debrid key, Nakama password | Sign-ins and keys of tracking services such as SIMKL, TMDB and MDBList |

Your AniList lists stay at AniList. Changes that still wait for AniList stay on the device where you made them.

Sync runs every 5 minutes while the app is open, when you start or leave the app, and when you tap *Sync now*.

## Create an account

Go to *Settings → Account*, or tap the profile at the top of *More*. You need an email address and a password with at least 10 characters. Confirm the address from the mail within 7 days.

## What the server sees

Your devices encrypt everything with a key before it is uploaded (libsodium: XChaCha20-Poly1305, X25519, Argon2id). The server at `api.seanimemobile.com`, a Cloudflare Worker with a D1 database and R2 storage, holds one sealed package of at most 10 MB per account. It sees your email address, your device names and public keys, the size of the package and when it changed. It does not see the content, your password or the data key. The app turns your password into a login key with Argon2id and sends only that, and the server stores a keyed hash of it. The server code is in [`account-server/`](../account-server/), and the [privacy page](https://seanimemobile.com/privacy#account) lists what it stores and for how long.

## Devices

*Settings → Account* lists every device with the time it was last seen, plus security events, each of which is also mailed to you. *Change encryption key* lets you pick the devices that keep access and removes all others, so a lost phone can't read anything new. With your password, a new device normally unlocks your data by itself. Without it, an already signed-in device has to approve the new one: both show the same 6-digit number, and *No* on either side ends the request.

## Sign in with a code

On the sign-in form, *Sign in with a code instead* mails you a 6-digit code that works once for 10 minutes. By default the code proves your mailbox, not your key. The device is signed in with its data locked, and it unlocks through an approval on another device, a recovery code or *Start fresh*, which deletes the synced data in the account. Right after a code sign-in you can set a new password without the old one, for 15 minutes.

## Sign in with an email code only (off by default)

*Sign in with an email code only* in *Settings → Account* is off by default and asks for your password. When it is on, the server keeps a sealed copy of your data key so that a mailed code alone is enough to get everything on a new device. That means the server can read your synced data while it is on, and so can anyone who gets into your mailbox. Turning it off deletes the server's copy at once, and both changes are mailed to you.

## Edit on the website (off by default)

With *Settings → Account → Edit on the website* turned on (the app asks for your password), you can unlock your synced settings at [seanimemobile.com/account](https://seanimemobile.com/account/) with your password or recovery code, change them and save. Your devices pick the change up at their next sync. While unlocked, the browser holds your data key in memory only, and it locks itself after 5 minutes without input or 2 minutes in another tab. Every unlock is mailed to you. Extension files, history and playlists stay in the app, and stored secrets are never shown. Turning the switch off, in the app or on the website, locks every browser at once. The [step-by-step guide](https://seanimemobile.com/docs/account#web-edit) has screenshots.

## The account page on the website

[seanimemobile.com/account](https://seanimemobile.com/account/) lists your [sessions](https://seanimemobile.com/docs/account#sessions), app and website, so you can sign out one or all others, and the security events with a filter for sign-ins. It never stores IP addresses.

## Recovery code and forgotten password

A recovery code is 26 characters you keep on paper or in a password manager. You only need it if all your devices are gone at once. Make one under *Settings → Account → Save a recovery code*. Forgot your password? *Forgot password* on the sign-in form opens the reset page of the website. Without a signed-in device and without a recovery code, synced data can't be opened by anyone, and you start fresh.

What this does not protect against, and the rest of the design, is written down on the [Account & sync page](https://seanimemobile.com/docs/account) of the website.
