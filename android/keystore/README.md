# Signing keys

## Dev key (`orbit-dev.jks`, committed on purpose)

`orbit-dev.jks` signs every APK that CI and GitHub Releases build, so a newer APK
installs as an update over an older one (Android refuses updates signed with a
different key, and uninstalling would wipe on-device trips and photos).

- Alias `orbit`, password `orbit-dev-only`. **Use it for sideloading only.**
- Never upload anything signed with it to Google Play.

## Play upload key (private, never in git)

The release workflow signs the Play bundle (`orbit-vX.Y.Z.aab`) with a private
upload key read from the repo's Actions secrets. Without them it builds no AAB.

| Secret | Value |
| --- | --- |
| `ORBIT_UPLOAD_KEYSTORE_BASE64` | `base64 -w0 upload.jks` |
| `ORBIT_UPLOAD_KEYSTORE_PASSWORD` | keystore password |
| `ORBIT_UPLOAD_KEY_ALIAS` | key alias, e.g. `upload` |
| `ORBIT_UPLOAD_KEY_PASSWORD` | key password |

Make the key once and keep the `.jks` and passwords somewhere safe, outside git:

```sh
keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

Use Play App Signing: Google holds the app signing key, so a lost upload key can
be reset from Play Console. Add the SHA-1 and SHA-256 of both the upload key and
Play's app signing key (Play Console → Test and release → App integrity) to the
Android app in Firebase project orbit-7ae96, or Google sign-in fails in Play builds.
