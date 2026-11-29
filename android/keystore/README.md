# Dev signing key

`orbit-dev.jks` signs every Orbit APK built by CI, so a newer APK installs as an
update over an older one (Android refuses updates signed with a different key,
and uninstalling would wipe v0's on-device trips and photos).

- Alias `orbit`, password `orbit-dev-only` — deliberately committed. **Use it for sideloading only.**
- Before publishing to the Play Store, create a private upload key, store it in GitHub
  secrets and pass it via `ORBIT_KEYSTORE_FILE`, `ORBIT_KEYSTORE_PASSWORD`,
  `ORBIT_KEY_ALIAS`, `ORBIT_KEY_PASSWORD` (see `app/build.gradle`).
