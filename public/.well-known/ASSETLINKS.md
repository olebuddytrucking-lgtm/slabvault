# Digital Asset Links

`assetlinks.json` is served at https://getslabvault.com/.well-known/assetlinks.json.

The SHA-256 fingerprint already in the file is the **upload key** (the same certificate that signed the current sideload APK).

After the first Android App Bundle is uploaded to Play Console, open Release → Setup → App signing and copy the **App signing key certificate** SHA-256 (colon-separated, uppercase). Add that fingerprint to the `sha256_cert_fingerprints` array in `assetlinks.json`, keeping the upload-key fingerprint too.

The file must be live on the production domain for the Play TWA to open without a URL bar. That happens when this branch is merged and deployed to production — do not add a broken or unenrolled fingerprint beforehand.
