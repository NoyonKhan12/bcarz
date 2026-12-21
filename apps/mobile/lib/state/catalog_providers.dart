import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/api_client.dart';
import '../models/models.dart';
import 'api_provider.dart';

List<T> _mapList<T>(dynamic data, T Function(Map<String, dynamic>) fromJson) {
  if (data is! List) return <T>[];
  return data.whereType<Map<String, dynamic>>().map(fromJson).toList();
}

/// Static catalog data is cached for the session (the server already sends
/// 60s–1h Cache-Control; the app keeps it alive across screens).
final catalogProvider = FutureProvider<List<CatalogRoute>>((ref) async {
  final client = await ref.watch(apiClientProvider.future);
  ref.keepAlive();
  final data = await client.get('booking-catalog');
  return _mapList<CatalogRoute>(data, CatalogRoute.fromJson);
});

final cityRegionsProvider = FutureProvider<List<CityRegion>>((ref) async {
  final client = await ref.watch(apiClientProvider.future);
  ref.keepAlive();
  final data = await client.get('city-regions');
  return _mapList<CityRegion>(data, CityRegion.fromJson);
});

final districtsProvider = FutureProvider<List<District>>((ref) async {
  final client = await ref.watch(apiClientProvider.future);
  ref.keepAlive();
  final data = await client.get('districts');
  return _mapList<District>(data, District.fromJson);
});

final airportsProvider = FutureProvider<List<CatalogAirport>>((ref) async {
  final client = await ref.watch(apiClientProvider.future);
  ref.keepAlive();
  final data = await client.get('airports');
  return _mapList<CatalogAirport>(data, CatalogAirport.fromJson);
});

final bookingZonesProvider = FutureProvider<Map<String, MapZone>>((ref) async {
  final client = await ref.watch(apiClientProvider.future);
  ref.keepAlive();
  final data = await client.get('booking-zones');
  if (data is! Map<String, dynamic>) return {};
  return parseZones(data);
});

/// District region lists, loaded per district and cached (only the selected
/// districts are fetched, like the web's useDistrictDirectory).
final districtRegionsProvider =
    FutureProvider.family<List<DistrictRegion>, String>((ref, districtId) async {
  final client = await ref.watch(apiClientProvider.future);
  ref.keepAlive();
  final data = await client.get('districts/$districtId/regions');
  return _mapList<DistrictRegion>(data, DistrictRegion.fromJson);
});

/// Saved addresses for the signed-in customer. Refreshed on demand
/// (invalidate after add/remove).
final savedAddressesProvider = FutureProvider<List<SavedAddress>>((ref) async {
  final client = await ref.watch(apiClientProvider.future);
  try {
    final data = await client.get('saved-addresses');
    return _mapList<SavedAddress>(data, SavedAddress.fromJson);
  } on ApiError catch (error) {
    if (error.status == 401 || error.status == 403) return [];
    rethrow;
  }
});
