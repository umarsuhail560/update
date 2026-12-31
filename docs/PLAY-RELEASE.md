# NutriScan AI 1.8.1 release checklist

Package com.nutriscan.ai, version code 14, minimum API 24, target API 36.
Use this APK for direct tests only. Do not submit this direct-download build to Play.
Keep the existing signing key and its password backed up securely outside the release directory.
Check the package name, version code and upload certificate against Play Console before submitting.

## Before public distribution

- Connect a real phone and test a clean install and upgrade from 1.1. Grant, deny, and revoke camera access. Test rotation, backgrounding, low light, unknown products, and a damaged barcode. Compare nutrition and allergens against the printed label.
- Test first launch in airplane mode, offline English OCR, database lookup, guest history and reconnection. Verify that choosing a photo never silently creates a definitive nutrition or allergy result from a category guess.
- Verify Firebase authentication, email verification, password reset, Google sign-in where offered, and isolation across two accounts. Review and deploy firestore.rules to the configured database before testing deletion. The change permits owners to remove their own feedback. Test an account with saved scans and feedback. Verify deletion in Authentication and Firestore and test interrupted deletion and retry. Test only with disposable accounts.
- Confirm the privacy text, retention, public support contact, and data flows. Publish /privacy and /delete-account on the production website. Verify both URLs while signed out and complete deletion on the website without reinstalling the app.
- Complete Data safety, Health apps declaration, app access instructions, content rating, audience and ads declarations in Play Console. Review third-party data and model licenses and attribution. Check Play Console testing eligibility and pre-launch report.
- Avoid accuracy claims based on catalog photos. Run a separate camera evaluation with unseen products and record abstentions and errors per category.

## Evidence

See ml_training/network-evaluation.json for the category model. Each cutoff records accepted predictions then correct predictions. Each category records test count then correct count. The linear baseline is in ml_training/catalog-evaluation.json. These scores do not measure barcode, OCR, exact product identification or nutrition accuracy.

[Health apps](https://support.google.com/googleplay/android-developer/answer/16679511) · [Account deletion](https://support.google.com/googleplay/android-developer/answer/13327111) · [Target API](https://support.google.com/googleplay/android-developer/answer/16561298)

## Category-assisted label matching

Camera and Upload share the optional Category control. Auto-detect keeps the original recognition path. A chosen category prioritizes candidates with label evidence, then breaks ties by the overlap between label tokens and the product name. The barcode path takes precedence. A category selection cannot establish an exact product by itself.

Run these checks from the repository root with the installed tsx runner.

- `node_modules/.bin/tsx.cmd scripts/check-category-ranking.ts` uses the first 15 eligible catalog products per category and their brand/name tokens.
- `node_modules/.bin/tsx.cmd scripts/check-category-ranking.ts --partial` skips the first 15 eligible rows per category and removes one middle token from each query.

Each run searches a small in-memory sample, uses the correct category as input and compares against text alone. Multiple variants can have identical names. Neither test evaluates camera OCR, real user choices, the full database or the visual model. Do not quote these results as app accuracy.

## Update testing

The direct APK checks the public GitHub releases feed when opened, on refocus after five minutes and on manual retry. Publish a versioned vX.Y.Z-android-test release with a signed NutriScan.apk. Keep src/release.json and android/app/build.gradle in sync. Verify Android prompts for Update over the previous APK and that history is retained. The browser simulation in scripts/check-android-update.cjs uses a mock release and requires Chrome and playwright-core.

Before preparing a separate Play build, confirm ownership of com.nutriscan.ai in Play Console and verify the upload certificate. If the listing belongs to a different publisher, a new package and corresponding Firebase registration are required for Play. Keep the existing ID for upgrades of direct test installs. A Play build must disable external APK links, enable playDistribution, register PlayUpdates in MainActivity and publish matching release notes. Test with two versions on the internal track using a Play-installed baseline. Verify confirmation, cancellation and resumption.

For the web app, open the existing production build, publish a newer build, refocus the app and check Settings. Wait for service worker installation to finish. Update now activates the waiting worker and reloads. Test offline launch after that reload.
