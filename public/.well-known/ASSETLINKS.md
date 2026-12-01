# Digital Asset Links

`assetlinks.json` is served at https://getslabvault.com/.well-known/assetlinks.json.

The file has a single statement for package `com.slabvault.app` with two SHA-256 fingerprints, both verified from Play Console certificates with openssl:

- **App signing key** (Play App Signing, `deployment_cert.der`): `75:F5:9C:38:73:AE:8D:0A:DF:B2:FA:FF:C6:05:16:D8:48:82:9F:22:67:D9:AC:F0:09:27:65:12:4D:69:6B:32`
- **Upload key** (same certificate as the local Bubblewrap keystore): `D5:13:44:8F:F9:1A:C1:93:9E:1A:36:F7:14:07:00:6F:40:8D:65:33:34:26:61:E1:2B:43:4D:CE:5C:73:65:DC`

The TWA will not hide the URL bar until this file is live on the production domain, which happens when this branch is merged and deployed to production.
