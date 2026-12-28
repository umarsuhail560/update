# NutriScan Android

The standalone Android app uses com.nutriscan.ai. The web assets are built with Vite and copied by Capacitor. The APK does not include the Express server. The original server, development tools and web admin interface remain separate. Do not deploy the legacy server as an authentication service.

## Account setup

The Firebase web configuration in firebase-applet-config.json targets proverbial-mode-06shk. It uses the named database in firebase.json. To use another project, replace the Firebase client configuration and the database ID in both files before rebuilding. Never embed a service account or private key.

1. In Firebase Authentication enable Email/Password, choose a password policy of at least eight characters, and review verification and recovery email templates. Leave the Firebase-hosted email action handler enabled.
2. Check that the named Firestore database exists. Review the feedback admin address in firestore.rules. From a Firebase CLI session authorized to manage that database, deploy with `firebase deploy --only firestore:rules --project proverbial-mode-06shk`. These rules require verified email and scope profile and scan access to the owner.
3. Register with a mailbox you control, follow the verification link, sign in and relaunch. Try a duplicate signup and an incorrect password. Use Forgot Password, complete the hosted reset, then verify that the old password fails and the new one works.
4. On two devices test edits, favorites and deletes in airplane mode, restart and reconnect. Check that another account cannot see these scans. Guest history is shared by guest sessions on the device. Manually added catalog entries remain device-local. Avoid shared devices for sensitive data. Offline Firestore caches can outlive logout.

Older local-only email accounts must register through Firebase. Password digests and unsigned local sessions are no longer accepted. There is no automatic transfer of legacy account histories. Back up existing data before upgrading.

## Offline assets

- TensorFlow.js MobileNet V1 alpha 0.25, input size 224, pretrained ImageNet classifier from https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.25_224/model.json with local shards in public/models/mobilenet. The classifier provides object suggestions. It cannot infer exact nutrition values from appearance.
- Local English Tesseract OCR, barcode decoding, and the existing 50,200-record packaged catalog. Searches and missing barcode lookups may contact Open Food Facts when online. Photos are analyzed on device. Account records can include image data and sync to Firestore.
- The Android-only supplement in android/app/src/main/assets/products.db is a SQLite FTS4 database. On first use the app copies it to its private storage. Allow at least 80 MB extra free space for this database plus space for the original IndexedDB catalog. The desktop preview only has the original catalog.
- Source release [CodeJetNet food-data](https://github.com/codejetnet/food-data/releases/tag/data-20261019-7) from [Open Food Facts](https://world.openfoodfacts.org/data) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) and [USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets/) public domain. The derived supplemental database is supplied under ODbL 1.0. Provide access to the database and attribution with any public distribution. To regenerate it place the release manifest as .tools/catalog.json and extracted foods-GB.db, foods-US.db, foods-DE.db and foods-FR.db in .tools, then run `node scripts/extend-catalog.mjs`. Increment the private database filename in PackagedFoods.java before shipping a new dataset.
- The supplement requires valid GTIN checksums, plausible macro and energy values, and populated nutrient fields. It excludes previously indexed codes and caps each country at 120,000 rows. It has no ingredient lists. Verify dietary and allergy information against the physical label. Data quality and barcode coverage vary.
- Device voices depend on installed offline speech packs for the selected language. The catalog retains original names. Some screens and generated recommendations still contain English.

## Rebuild and signing

Use Node 24, npm ci, Java 21, Android platform 36 and build tools 35/36. Run npm test and npm run lint. On Windows use scripts/android-release.ps1. The script uses the ignored local .tools toolchain or JAVA_HOME and ANDROID_HOME. For release signing set NUTRI_KEYSTORE to a private PKCS12 path and NUTRI_PASSWORD to its store/key password with alias nutriscan. Without these variables the script uses .tools/nutriscan.p12 with the Windows user-protected .tools/signing.dpapi on the original machine. Keep the keystore and a recoverable password backup in secure storage before publishing. Do not distribute signing files. For an existing Play listing use its registered upload key and increment versionCode.

Before release install the signed APK on a real Android phone. Test first launch in airplane mode, camera denial and retry, gallery upload, an unknown image, a known barcode, database search, languages, theme persistence, voice playback and navigation. Confirm the signed bundle in Play internal testing, publish required privacy disclosures, and review catalog licensing before public distribution.

