import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Runtime endpoint configuration.
///
/// The backend compares the `Origin` header on every mutating request
/// against its own PUBLIC_ORIGIN, so the app must send the exact string the
/// server expects. Defaults:
/// - base URL: `http://10.0.2.2:4400/v1` on Android (emulator host alias),
///   `http://127.0.0.1:4400/v1` on other native platforms. Web uses the
///   browser's current origin with the same-origin `/api/v1` proxy.
/// - origin: `http://localhost:3300` — the compose default PUBLIC_ORIGIN,
///   and demo mode additionally requires a localhost origin.
///
/// Production overrides come from --dart-define; dev overrides can be set on
/// the hidden dev-settings screen (stored in shared_preferences).
class AppConfig {
  const AppConfig._({
    required this.baseUrl,
    required this.origin,
    this.mapTiles,
  });

  final String baseUrl;
  final String origin;
  final String? mapTiles;

  static const _defineBaseUrl = String.fromEnvironment(
    'BCARZ_API_BASE',
    defaultValue: '',
  );
  static const _defineOrigin = String.fromEnvironment(
    'BCARZ_ORIGIN',
    defaultValue: '',
  );
  static const _defineTiles = String.fromEnvironment(
    'BCARZ_MAP_TILES',
    defaultValue: '',
  );

  static const prefsKeyBaseUrl = 'bcarz_dev_base_url';
  static const prefsKeyOrigin = 'bcarz_dev_origin';
  static const prefsKeyTiles = 'bcarz_dev_map_tiles';

  /// Default base URL for local development. iOS simulator and macOS reach
  /// the Mac loopback directly; the Android emulator needs the 10.0.2.2 alias.
  static String devBaseUrl() {
    if (kIsWeb) return '${Uri.base.origin}/api/v1';
    return Platform.isAndroid
        ? 'http://10.0.2.2:4400/v1'
        : 'http://127.0.0.1:4400/v1';
  }

  static const devOrigin = 'http://localhost:3300';

  /// Build-time (dart-define) production config, if provided.
  static AppConfig? productionDefaults() {
    if (_defineBaseUrl.isEmpty || _defineOrigin.isEmpty) return null;
    return AppConfig._(
      baseUrl: _defineBaseUrl,
      origin: _defineOrigin,
      mapTiles: _defineTiles.isEmpty ? null : _defineTiles,
    );
  }

  /// Resolves: dev-settings override -> dart-define -> platform default.
  static Future<AppConfig> load() async {
    final production = productionDefaults();
    final prefs = await SharedPreferences.getInstance();
    final overrideBase = prefs.getString(prefsKeyBaseUrl);
    final overrideOrigin = prefs.getString(prefsKeyOrigin);
    final overrideTiles = prefs.getString(prefsKeyTiles);
    if (overrideBase == null || overrideBase.isEmpty) return production ?? _dev(overrideTiles);
    return AppConfig._(
      baseUrl: overrideBase,
      origin: (overrideOrigin == null || overrideOrigin.isEmpty) ? devOrigin : overrideOrigin,
      mapTiles: (overrideTiles == null || overrideTiles.isEmpty)
          ? (_defineTiles.isEmpty ? null : _defineTiles)
          : overrideTiles,
    );
  }

  static AppConfig _dev(String? tiles) => AppConfig._(
        baseUrl: devBaseUrl(),
        origin: kIsWeb ? Uri.base.origin : devOrigin,
        mapTiles: tiles,
      );

  static const defaultTiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

  String get tileUrl => mapTiles ?? defaultTiles;

  Map<String, String> toJson() => {
        'baseUrl': baseUrl,
        'origin': origin,
        if (mapTiles != null) 'mapTiles': mapTiles!,
      };
}
