import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_client.dart';
import '../config/app_config.dart';

/// Loads the resolved AppConfig (dart-define / dev override / platform default).
final configProvider = FutureProvider<AppConfig>((ref) => AppConfig.load());

/// The ApiClient is created once per resolved config. Rebuilding the config
/// (dev settings change) rebuilds the client; the old cookie jar is dropped,
/// which also drops the host-scoped session (re-auth) — the same behaviour
/// as switching base URL in any cookie-based client.
final apiClientProvider = FutureProvider<ApiClient>((ref) async {
  final config = await ref.watch(configProvider.future);
  ref.keepAlive();
  return ApiClient.create(config);
});

/// Convenience accessor that throws a StateError with a clear message if
/// the client is not ready yet. Screens guard on apiClientProvider first.
ApiClient apiClientOf(Ref ref) {
  final client = ref.read(apiClientProvider).value;
  if (client == null) {
    throw StateError('ApiClient not ready');
  }
  return client;
}
