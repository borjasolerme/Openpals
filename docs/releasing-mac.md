# Releasing the Mac app

A Mac release is signed with a Developer ID certificate, notarized by Apple,
stapled, and checked with Gatekeeper before it is published. Check for updates
in the app downloads `Openpals-mac-arm64.zip` from the latest **published**
GitHub release and installs it only when its signature matches the running
app's team and bundle identifier.

## Two ways to build

| Command | Credentials | Result |
| --- | --- | --- |
| `pnpm package:mac` | optional | A build. Notarized when Apple credentials are in the environment; otherwise it logs `Notarization skipped: …` and still finishes. |
| `pnpm release:mac` | required | A release. Stops unless every app and disk image is signed, notarized, stapled and accepted by Gatekeeper. |

Both run `scripts/release-mac.mjs`, which:

1. picks the Apple credentials (an App Store Connect API key wins over an
   Apple ID; a half-filled set is an error, never a silent skip);
2. runs `electron-builder --mac`, which signs the app and, with credentials,
   notarizes and staples it;
3. checks `codesign --verify --deep --strict` on every signed app;
4. with credentials: submits each `.dmg` to `xcrun notarytool`, staples apps
   and disk images, then requires `xcrun stapler validate` and
   `spctl --assess` (type `execute` for apps, `open` for disk images) to pass;
5. writes `release/Openpals-mac-arm64.zip` from the arm64 app with
   `ditto -c -k --sequesterRsrc --keepParent`.

Anything after `--` goes to electron-builder, for example
`node scripts/release-mac.mjs -- --arm64`.

## The release workflow

`.github/workflows/release-mac.yml` runs on a macOS runner when a tag named
`openpals-v*` is pushed, or by hand (**Actions → Release (macOS) → Run
workflow**) for such a tag. It never runs for a push to a branch, and only in
`borjasolerme/Openpals`. The `openpals-` prefix keeps upstream OpenMausBot's
`v*` tags from starting a release if they are ever pushed here.

```sh
git tag openpals-v0.1.141 <commit>
git push openpals openpals-v0.1.141
```

The workflow runs `pnpm release:mac` and leaves a **draft** release with the
zip and both disk images, targeting the tagged commit. Review it on GitHub
and publish it; installed apps see it from then on. The app compares the
release's target commit with the commit it was built from, so publish
releases from this workflow (or with `gh release create --target <sha>`), not
from a tag whose release targets a branch name.

## One-time setup

You need a paid [Apple Developer Program](https://developer.apple.com/programs/)
membership: Developer ID certificates and notarization are not available to
free accounts.

### 1. Developer ID Application certificate

1. In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/certificates/list),
   create a **Developer ID Application** certificate (or use the one you have)
   and install it in your login keychain.
2. In Keychain Access → My Certificates, right-click
   **Developer ID Application: <name> (<TEAM ID>)** → **Export…** → a `.p12`
   with a strong password.
3. `base64 -i DeveloperID.p12 | pbcopy` → secret `MAC_CERT_P12_BASE64`; the
   export password → secret `MAC_CERT_PASSWORD`.

Keep signing releases with the same team. Installed apps refuse an update
signed by another team.

### 2. App Store Connect API key (notarization)

1. [App Store Connect → Users and Access → Integrations → App Store Connect API](https://appstoreconnect.apple.com/access/integrations/api)
   → generate a **Team Key** with the **Developer** role.
2. Download the `.p8` (Apple offers it once) and note the **Key ID** and the
   **Issuer ID**.
3. `base64 -i AuthKey_XXXXXXXXXX.p8 | pbcopy` → secret
   `APPLE_API_KEY_P8_BASE64`; the Key ID → secret `APPLE_API_KEY_ID`; the
   Issuer ID → secret `APPLE_API_ISSUER`.

### 3. Repository secrets

Add these in **GitHub → borjasolerme/Openpals → Settings → Secrets and
variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `MAC_CERT_P12_BASE64` | The Developer ID Application `.p12`, base64 |
| `MAC_CERT_PASSWORD` | The `.p12` export password |
| `APPLE_API_KEY_P8_BASE64` | The App Store Connect `.p8` key, base64 |
| `APPLE_API_KEY_ID` | The key's Key ID |
| `APPLE_API_ISSUER` | The key's Issuer ID |

The workflow uses its own `GITHUB_TOKEN` (contents: write) to create the
draft; no personal token is needed.

## A release from your own Mac

With the Developer ID certificate in your keychain:

```sh
export APPLE_API_KEY=~/keys/AuthKey_XXXXXXXXXX.p8   # a path, not the key's text
export APPLE_API_KEY_ID=XXXXXXXXXX
export APPLE_API_ISSUER=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
pnpm release:mac
```

An Apple ID works too: `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` (from
[account.apple.com](https://account.apple.com) → App-Specific Passwords) and
`APPLE_TEAM_ID`. It passes the password to `notarytool` on the command line,
so prefer the API key. `APPLE_KEYCHAIN_PROFILE` (from
`xcrun notarytool store-credentials`) is accepted as well.

Then upload `release/Openpals-mac-arm64.zip` and the two `.dmg` files to a
release that targets the exact commit you built.

## Checking a download by hand

```sh
xcrun stapler validate /Applications/Openpals.app
spctl --assess --type execute --verbose=2 /Applications/Openpals.app   # source=Notarized Developer ID
codesign -dv --verbose=2 /Applications/Openpals.app 2>&1 | grep TeamIdentifier
```
