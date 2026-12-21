# bCarz Brand Kit

The approved road-cut symbol serves as the lowercase **b** in the **bCarz** wordmark. The standalone symbol is also supplied for app icons and small placements. The artwork was vector-traced from the approved preview. Logo SVGs contain paths and require no font installation.

| Use | Start here |
|---|---|
| Website header | `logos/svg/bcarz-horizontal-light.svg` on light backgrounds or `logos/svg/bcarz-horizontal-dark.svg` on dark backgrounds |
| Small placements | Standalone symbol or square app tile |
| Image upload | Transparent PNG or WebP, or the white-background JPEG |
| Printing | Vector PDF or EPS. Files use RGB artwork. Ask your printer to check conversions for its output process. |
| Website and PWA | Copy the contents of `web/` into the public root. Link the SVG favicon, Apple touch icon and manifest. Keep PWA assets beside the manifest. |
| iOS | Copy `AppIcon.appiconset` into the app asset catalog and select AppIcon in the target settings. The 1024 px icon is opaque. |
| Android | Merge `android/res/` into your Android app resources. Set the application icon to `@mipmap/ic_launcher` and the round icon to `@mipmap/ic_launcher_round`. Adaptive, monochrome and density-specific assets are included. |
| Flutter | Use the native iOS and Android resources in their respective app projects, or use `icons/bcarz-app-icon-1024.png` as input to an icon generator. |
| App stores | Use the separate Apple App Store and Google Play PNGs in `store/`. |
| Splash screens | Use the standalone splash mark and background color for native screens. The full portrait SVG and PNG are available for an in-app splash layout. |

**Palette** — Midnight `#141A24`, cobalt `#245BEE`, warm white `#FCFCFA`.

Preview launcher and splash assets on your target devices before release.
