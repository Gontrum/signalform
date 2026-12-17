# Signalform

[![CI](https://img.shields.io/github/actions/workflow/status/Gontrum/signalform/ci.yml?branch=main&style=flat-square&label=ci)](https://github.com/Gontrum/signalform/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Gontrum/signalform?display_name=tag&sort=semver&style=flat-square)](https://github.com/Gontrum/signalform/releases)
[![Docker Image](https://img.shields.io/badge/docker-ghcr.io%2Fgontrum%2Fsignalform-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/Gontrum/signalform/pkgs/container/signalform)
[![License](https://img.shields.io/github/license/Gontrum/signalform?style=flat-square)](LICENSE)

A self-hosted music player interface for [Lyrion Music Server (LMS)](https://lyrion.org/). Browse your local library and Tidal from a single web UI — with artist enrichment via Wikipedia, MusicBrainz, ListenBrainz, Deezer, Discogs and Fanart.tv.

![Signalform artist overview](docs/images/readme/artist-overview.png)

## What is Signalform?

Signalform sits in front of your existing LMS installation and gives it a modern web interface. It does not replace LMS — LMS still manages your music library, streaming service integrations, and audio output. Signalform adds:

- **Unified search** across your local library and Tidal. Qobuz tracks are recognised and preferred over Tidal wherever LMS surfaces them in your library, but Signalform does not search or browse Qobuz as a separate service
- **Library browsing** by album or by artist, sorted and filtered on the server, so the whole library is reachable rather than the first page of it
- **Shuffle and repeat** — both set on LMS, so they survive whatever else is controlling the player
- **Artist enrichment** — biographies from Wikipedia (Discogs when Wikipedia has none), genres from ListenBrainz and MusicBrainz, similar artists and top tracks from ListenBrainz and Deezer. Lookups are cached on disk, so a busy MusicBrainz server rarely leaves gaps
- **Artist hero images** via Fanart.tv
- **Queue management** and playback control
- **Playlists** — save the current queue as an LMS playlist, load it back, rename it, and remove single tracks from it
- **Sleep timer** — stop playback after a set duration (15/30/45/60 minutes)
- **Radio mode** — continuous playback based on artist similarity
- **Personal Radio** — dynamic queue built from your ListenBrainz listening history, with a configurable comfort/discovery blend. Works with a fresh account too: until ListenBrainz has computed your statistics, Signalform counts your listens itself
- **Loved Tracks Radio** — continuous playback drawn from the tracks you've loved on ListenBrainz
- **Scrobbling** — automatically reports played tracks to your ListenBrainz profile
- **Love tracks** — mark tracks as loved on ListenBrainz directly from the player
- **Wake-on-LAN** — wakes a sleeping LMS server automatically when you open the app
- **PWA support** — installable on desktop and mobile via browser

## Interface

Signalform is built around fast browsing, rich artist context, and simple playback control.

### Search and playback

Search local and streaming libraries side by side while keeping the current queue and player controls visible.

![Signalform search results](docs/images/readme/search-results.png)

### Artist detail and discovery

Artist pages combine biographies, tags, related releases, and streaming results in one place.

![Signalform search autocomplete](docs/images/readme/search-autocomplete.png)

### Setup and configuration

Configure LMS connectivity, player selection, language, and optional enrichment APIs from the built-in settings flow.

![Signalform settings](docs/images/readme/settings.png)

### Mobile (PWA)

The Now Playing view is designed for one-handed use — cover art, playback controls, love button, and queue preview in a single scroll.

<img src="docs/images/readme/now-playing-mobile.png" alt="Signalform Now Playing on iPhone" width="390"/>

## Architecture

Signalform follows a **Functional Core / Imperative Shell** architecture across
the monorepo. Pure domain logic lives in `core/`, while framework code, I/O,
and external integrations stay in `shell/`.

Contributor-facing architecture details live in
[CONTRIBUTING.md](CONTRIBUTING.md) and the full reference is in
[docs/architecture.md](docs/architecture.md).

## Requirements

- A running [Lyrion Music Server](https://lyrion.org/) instance reachable on your network
- Linux, macOS, or any Docker host that can run Linux containers
- The LMS player you want to control must already exist in LMS

## Known limitations

- **One player at a time.** Signalform controls a single LMS player, chosen in
  the setup wizard or in Settings. Switching players means changing that
  setting; there is no multiroom view, no grouping, and no per-player state —
  radio mode in particular is process-wide, not per player. LMS itself still
  handles as many players as you like; Signalform just points at one of them.
- **Qobuz is not browsable.** Search and library browsing cover the local
  library and Tidal. Qobuz tracks are recognised when LMS surfaces them, but
  there is no Qobuz tab and no Qobuz search.
- **"Recently added" stops at 100 albums.** That is the LMS `browseagelimit`
  preference, not a Signalform limit; the library view says so where it applies.

## Installation

### Linux / macOS

Run the one-line installer on the machine where you want to host Signalform:

```bash
curl -fsSL https://raw.githubusercontent.com/Gontrum/signalform/main/install.sh | bash
```

The installer will:

1. Download the latest release
2. Walk you through a setup wizard (LMS host, port, player)
3. Register a system service (systemd on Linux, launchd on macOS) so Signalform starts automatically

After installation, open `http://<your-host>:3001` in your browser.

### Docker

Signalform is also available as a container image via GitHub Container Registry.
The container stores its runtime config in `/app/config/config.json`, so you should
persist `/app/config` either as a bind mount or as a named Docker volume. The same
directory holds `discovery-cache.json`, a lookup cache, and `radio-state.json`,
which lets radio mode resume after a restart. Both are safe to delete.

#### Option A: Bind mount

This is often the most transparent setup because the config lives in a normal host directory:

```bash
mkdir -p ./signalform-config

docker run -d \
  --name signalform \
  --restart unless-stopped \
  -p 3001:3001 \
  -v "$(pwd)/signalform-config:/app/config" \
  ghcr.io/gontrum/signalform:latest
```

#### Option B: Named volume

This is the more Docker-native option and avoids host-path setup:

```bash
docker volume create signalform-config

docker run -d \
  --name signalform \
  --restart unless-stopped \
  -p 3001:3001 \
  -v signalform-config:/app/config \
  ghcr.io/gontrum/signalform:latest
```

Then open `http://<your-host>:3001` in your browser and complete the setup wizard.

Both approaches keep `config.json` persistent across container updates and restarts.

To use a specific release instead of `latest`, replace the tag, for example:

```bash
docker run -d \
  --name signalform \
  --restart unless-stopped \
  -p 3001:3001 \
  -v "$(pwd)/signalform-config:/app/config" \
  ghcr.io/gontrum/signalform:v1.8.0
```

### Installer options

| Option                 | Description                                                    |
| ---------------------- | -------------------------------------------------------------- |
| `--version <ver>`      | Install a specific release (e.g. `0.9.0`). Defaults to latest. |
| `--install-dir <path>` | Override the installation directory.                           |
| `--port <port>`        | Port Signalform listens on (default: `3001`).                  |
| `--lms-host <host>`    | LMS host address.                                              |
| `--lms-port <port>`    | LMS port (default: `9000`).                                    |
| `--player-id <id>`     | LMS player MAC address.                                        |
| `--no-service`         | Install files only; skip service registration.                 |
| `--yes`                | Non-interactive; accept all prompts.                           |
| `--dry-run`            | Show what would be done without making any changes.            |

## Update

```bash
signalform update
```

For Docker installs, pull the new image tag and recreate the container while reusing the
same bind-mounted directory or named volume.

## Uninstall

```bash
signalform uninstall
```

For Docker installs:

```bash
docker rm -f signalform
```

If you used a named volume and want to remove the saved config as well:

```bash
docker volume rm signalform-config
```

## Setup wizard

On first launch, Signalform opens a setup wizard in your browser. It will ask for:

1. **LMS connection** — the IP address and port of your LMS server
2. **Player** — which LMS player Signalform should control (auto-discovered)
3. **API keys** — optional, but recommended for the best experience:
   - **Fanart.tv** — enables high-quality artist images
   - **Discogs** — enables album browsing by tag and fills in artist and album texts that Wikipedia lacks

### Connecting ListenBrainz

Biographies, similar artists and genre radio work without any account. Scrobbling, track loving, Personal Radio and Loved Tracks Radio use a [ListenBrainz](https://listenbrainz.org/) account. With a token saved, Signalform also sends it on read requests: ListenBrainz now refuses some of them anonymously (artist top tracks among them), so a token makes top tracks and radio more reliable:

1. Create a free account at [listenbrainz.org](https://listenbrainz.org/)
2. Copy your user token from [listenbrainz.org/settings](https://listenbrainz.org/settings/)
3. In Signalform, open Settings and enter your ListenBrainz username and token. Save.

### Getting a Fanart.tv API key

1. Create a free account at [fanart.tv](https://fanart.tv/register/)
2. After logging in, go to your [profile page](https://fanart.tv/profile/) and scroll down to **API key**
3. Copy the key and paste it into the wizard

The Fanart.tv key is optional. You can skip it during setup and add them later via the Settings page.

### Getting a Discogs token

Discogs answers no request without a token, so album browsing by tag and the Discogs texts stay off until you add one:

1. Create a free account at [discogs.com](https://www.discogs.com/)
2. Open [Settings → Developers](https://www.discogs.com/settings/developers) and click **Generate new token**
3. Paste it into the wizard, or later into the Discogs field in Settings

The token takes effect immediately, no restart needed.

## iOS / iPadOS (PWA)

Signalform can be installed as a PWA on iPhone and iPad via Safari → Share → Add to Home Screen.

**Known limitations on iOS:**

- **No background audio** — music pauses when the app is backgrounded or the screen locks. This is a WebKit restriction.
- **Safari only** — "Add to Home Screen" works only in Safari on iOS.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, architecture overview, and contribution guidelines.
A map of all documentation is in [docs/README.md](docs/README.md).

## License

MIT — see [LICENSE](LICENSE).
