# NutriScan AI 1.4.1 release checklist

Package com.nutriscan.ai, version code 6, minimum API 24, target API 36.
Use the APK for direct device tests. Use the AAB for Play internal testing.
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

Keep src/release.json and android/app/build.gradle in sync. Deploy the matching web build to nutri-scan-ai-olive.vercel.app so Android can read public release notes. Only Google Play can signal that an Android update is available. Test a signed Play installation of version 5 against a higher version code on an internal track. Verify the banner, Later, Settings, Play confirmation, cancellation and resumption. An APK installed directly may have no Play update available.

For the web app, open the existing production build, publish a newer build, refocus the app and check Settings. Wait for service worker installation to finish. Update now activates the waiting worker and reloads. Test offline launch after that reload.
