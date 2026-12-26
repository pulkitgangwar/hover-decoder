# Hover Decoder

Hover over a Unix timestamp, cron expression, JWT or base64 string to see what it means. It works in every file type, and everything is decoded on your machine.

![Hovering over a cron expression shows "Every 15 minutes, between 09:00 AM and 05:59 PM, Monday through Friday" and the next three runs](images/cron.png)

No more pasting tokens into websites to find out what is inside.

## Features

### Unix timestamps

See the local time, UTC, ISO 8601 and how long ago it was. Seconds, milliseconds, microseconds and nanoseconds are detected automatically.

![Hovering over 1798183516 in a JSON file shows the date in local time, UTC and ISO 8601](images/timestamp.png)

### Cron expressions

Read the schedule in plain English and check the next three runs, as in the first screenshot.

| Format | Example |
|:--|:--|
| Standard | `*/15 9-17 * * 1-5` |
| With seconds | `*/10 * * * * *` |
| Shortcuts | `@daily`, `@hourly`, `@weekly` |
| AWS EventBridge | `cron(0 10 ? * MON-FRI *)` |
| Quartz with a year | `0 0 12 ? * MON *` |

Next runs assume the schedule is in UTC, as most hosted schedulers do. You can change this in the settings.

### JSON Web Tokens

See the payload and header, when the token was issued, and whether it has expired.

![Hovering over a JWT shows that it has expired, with its issue and expiry times, payload and header](images/jwt.png)

The signature is **not** verified. The hover shows what a token says, not whether it is genuine.

### Base64

See the decoded text, with JSON formatted for you. Handy for Kubernetes secrets. Both standard and URL-safe base64 work, and images, PDFs and archives are identified by type.

![Hovering over a base64 value in a Kubernetes secret shows the database URL inside it](images/base64.png)

Short strings without `=` padding look like ordinary words, so anything under 16 characters is skipped. To decode one anyway, select it and hover over the selection. This also works for base64 that wraps over several lines.

### Copy the result

Every hover has a link to copy the decoded value.

## Settings

| Setting | Default | What it does |
|:--|:--|:--|
| `hoverDecoder.timestamp.enabled` | `true` | Decodes timestamps |
| `hoverDecoder.cron.enabled` | `true` | Explains cron expressions |
| `hoverDecoder.jwt.enabled` | `true` | Decodes JWTs |
| `hoverDecoder.base64.enabled` | `true` | Decodes base64 |
| `hoverDecoder.cron.timezone` | `UTC` | Time zone that schedules run in: `UTC`, `local`, or a name such as `Asia/Kolkata` |

## Questions

**Are my tokens and secrets sent anywhere?** No. It has no telemetry and makes no network requests.

**Why does an ID show up as a date?** Any number with 10, 13, 16 or 19 digits that falls between 2001 and 2100 looks like a timestamp. If your files are full of IDs like that, turn off `hoverDecoder.timestamp.enabled` for that workspace.

**Why does my base64 show nothing?** The hover only appears when the result is readable text or a file type it knows. Other binary data is ignored.

Found something it should decode but doesn't? Please [open an issue](https://github.com/pulkitgangwar/hover-decoder/issues) with an example, but leave out real tokens and secrets.

## Development

You need Node.js 24.

```sh
npm install
npm test                    # unit tests
npm run test:integration    # tests inside a real VS Code
npm run package             # builds the .vsix file
```

Press F5 in VS Code to try your changes in a new window. The integration tests download a copy of VS Code. To use one you already have, set `VSCODE_PATH` to its executable.

## License

[MIT](LICENSE). The bundled libraries are listed in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
