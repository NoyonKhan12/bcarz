import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/api_provider.dart';
import '../../theme/brand_colors.dart';
import '../../util/debouncer.dart';

/// Opens the map editor as a full-height sheet. Returns the selected
/// location (pin + suggested address) or null when dismissed without a
/// change commit. The sheet edits a working copy and pushes the pin through
/// reverse geocoding like the web TripMap.
Future<TripLocation?> showTripMapSheet(
  BuildContext context, {
  required String zoneId,
  required String label,
  required TripLocation initial,
  List<double>? regionCenter,
}) {
  return showModalBottomSheet<TripLocation>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (context) => SizedBox.expand(
      child: TripMapSheet(
        zoneId: zoneId,
        label: label,
        initial: initial,
        regionCenter: regionCenter,
      ),
    ),
  );
}

class TripMapSheet extends ConsumerStatefulWidget {
  const TripMapSheet({
    super.key,
    required this.zoneId,
    required this.label,
    required this.initial,
    this.regionCenter,
  });

  final String zoneId;
  final String label;
  final TripLocation initial;
  final List<double>? regionCenter;

  @override
  ConsumerState<TripMapSheet> createState() => _TripMapSheetState();
}

class _TripMapSheetState extends ConsumerState<TripMapSheet> {
  final MapController _mapController = MapController();
  MapZone? _zone;
  String? _zoneError;
  Pin? _pin;
  bool _locating = false;
  bool _addressLoading = false;
  String? _addressSuggestion;
  String _addressSource = '';
  final _debouncer = Debouncer(milliseconds: 160);

  @override
  void initState() {
    super.initState();
    _pin = widget.initial.pin;
    _loadZone();
  }

  @override
  void dispose() {
    _debouncer.dispose();
    _mapController.dispose();
    super.dispose();
  }

  Future<void> _loadZone() async {
    try {
      final client = await ref.read(apiClientProvider.future);
      final data = await client.get('booking-zones') as Map<String, dynamic>;
      final zones = parseZones(data);
      final zone = zones[widget.zoneId];
      if (zone == null) {
        setState(() => _zoneError = 'load');
        return;
      }
      final target = _pin != null
          ? LatLng(_pin!.lat, _pin!.lng)
          : (widget.regionCenter != null
              ? LatLng(widget.regionCenter![0], widget.regionCenter![1])
              : LatLng(zone.center[0], zone.center[1]));
      final zoom = _pin != null
          ? 16.0
          : (widget.regionCenter != null ? 14.0 : (zone.zoom ?? 14).toDouble());
      setState(() {
        _zone = zone;
        _zoneError = null;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _mapController.move(target, zoom);
      });
    } catch (_) {
      if (mounted) setState(() => _zoneError = 'load');
    }
  }

  void _select(LatLng point) {
    final zone = _zone;
    if (zone == null) return;
    final precise = Pin(lat: _round(point.latitude), lng: _round(point.longitude));
    if (!zone.contains(precise.lat, precise.lng)) {
      setState(() => _zoneError = 'boundary');
      return;
    }
    setState(() {
      _pin = precise;
      if (_zoneError == 'boundary' || _zoneError == 'location') _zoneError = null;
      _addressLoading = true;
      _addressSuggestion = null;
    });
    _debouncer.run(() => _reverseGeocode(precise));
  }

  double _round(double value) => double.parse(value.toStringAsFixed(6));

  Future<void> _reverseGeocode(Pin pin) async {
    try {
      final bangla = LanguageProvider.of(context) == AppLanguage.bn;
      final client = await ref.read(apiClientProvider.future);
      final result = await client.post('map/address', body: {
        'lat': pin.lat,
        'lng': pin.lng,
        'zone': widget.zoneId,
        'locale': bangla ? 'bn' : 'en',
      }) as Map<String, dynamic>;
      if (!mounted) return;
      final address = result['address'] as String?;
      final source = result['source'] as String? ?? '';
      if (_pin == pin) {
        setState(() {
          _addressLoading = false;
          _addressSuggestion = address;
          _addressSource = source;
        });
      }
    } catch (_) {
      if (mounted && _pin == pin) {
        setState(() {
          _addressLoading = false;
          _addressSuggestion = null;
          _addressSource = '';
        });
      }
    }
  }

  Future<void> _locate() async {
    if (_locating) return;
    setState(() {
      _locating = true;
      if (_zoneError == 'location') _zoneError = null;
    });
    try {
      var serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        serviceEnabled = await Geolocator.openLocationSettings();
      }
      final permission = await Geolocator.checkPermission();
      final granted = permission == LocationPermission.always ||
              permission == LocationPermission.whileInUse ||
              await Geolocator.requestPermission() == LocationPermission.whileInUse ||
              await Geolocator.requestPermission() == LocationPermission.always;
      if (!granted) throw Exception('denied');
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.low, timeLimit: Duration(seconds: 8)),
      );
      if (!mounted) return;
      _select(LatLng(position.latitude, position.longitude));
    } catch (_) {
      if (mounted) setState(() => _zoneError = 'location');
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  void _commit() {
    Navigator.of(context).pop(TripLocation(
      address: _addressSuggestion ?? widget.initial.address,
      pin: _pin,
    ));
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final scheme = Theme.of(context).colorScheme;
    final config = ref.watch(configProvider).value;
    final tiles = config?.tileUrl ?? AppConfigProxy.defaultTiles;
    final zone = _zone;
    return Column(
      children: [
        AppBar(
          title: Text(widget.label),
          leading: IconButton(
            icon: const Icon(Icons.close),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: Text(
            t(
              'Tap inside the service area to set the map location, or move the map and use its center.',
              'সেবা এলাকার ভেতরে ট্যাপ করে অবস্থান নির্ধারণ করুন, অথবা মানচিত্র সরিয়ে তার কেন্দ্র ব্যবহার করুন।',
            ),
            style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 13),
          ),
        ),
        Expanded(
          child: zone == null
              ? Center(
                  child: Text(
                    t('The map could not fully load. You can continue with the typed address.',
                        'মানচিত্র পুরোপুরি লোড হয়নি। ঠিকানা লিখে এগিয়ে যেতে পারেন।'),
                  ),
                )
              : FlutterMap(
                  mapController: _mapController,
                  options: MapOptions(
                    initialCenter: LatLng(zone.center[0], zone.center[1]),
                    initialZoom: (zone.zoom ?? 14).toDouble(),
                    minZoom: 7,
                    maxZoom: 19,
                    onTap: (tapPosition, point) => _select(point),
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: tiles,
                      maxZoom: 19,
                      userAgentPackageName: 'com.bcarz.app',
                    ),
                    PolygonLayer(
                      polygons: [
                        Polygon(
                          points: [
                            LatLng(zone.bounds[0], zone.bounds[1]),
                            LatLng(zone.bounds[2], zone.bounds[1]),
                            LatLng(zone.bounds[2], zone.bounds[3]),
                            LatLng(zone.bounds[0], zone.bounds[3]),
                          ],
                          color: BrandColors.blueGray.withValues(alpha: 0.08),
                          borderColor: BrandColors.darkSlateGray,
                          borderStrokeWidth: 2,
                        ),
                      ],
                    ),
                    if (_pin != null)
                      MarkerLayer(
                        markers: [
                          Marker(
                            point: LatLng(_pin!.lat, _pin!.lng),
                            width: 26,
                            height: 26,
                            child: const DecoratedBox(
                              decoration: BoxDecoration(
                                color: BrandColors.darkSlateGray,
                                shape: BoxShape.circle,
                                border: Border.fromBorderSide(
                                  BorderSide(color: Colors.white, width: 3),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    const SimpleAttributionLayer(
                      builder: _attribution,
                    ),
                  ],
                ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: zone == null ? null : () => _select(_mapController.camera.center),
                      icon: const Icon(Icons.center_focus_strong),
                      label: Text(t('Use map center', 'মানচিত্রের কেন্দ্র ব্যবহার করুন'), textAlign: TextAlign.center),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: zone == null || _locating ? null : _locate,
                      icon: _locating
                          ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.my_location),
                      label: Text(
                        _locating
                            ? t('Finding your location…', 'আপনার অবস্থান খোঁজা হচ্ছে…')
                            : t('Use my location', 'আমার অবস্থান ব্যবহার করুন'),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
                ],
              ),
              if (_pin != null) ...[
                const SizedBox(height: 8),
                Text(
                  '${t('Selected coordinates', 'নির্বাচিত স্থানাঙ্ক')} ${_pin!.lat.toStringAsFixed(6)}, ${_pin!.lng.toStringAsFixed(6)}',
                  style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
                ),
                const SizedBox(height: 4),
                if (_addressLoading)
                  Text(t('Finding the address…', 'ঠিকানা খোঁজা হচ্ছে…'), style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant))
                else if (_addressSuggestion != null)
                  Text(
                    _addressSource == 'geonames'
                        ? t('Nearby address by GeoNames. Check it before continuing.',
                            'নিকটবর্তী ঠিকানার সূত্র GeoNames। এগোনোর আগে যাচাই করুন।')
                        : t('Check the suggested address.', 'সাজেস্ট করা ঠিকানাটি যাচাই করুন।'),
                    style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
                  )
                else
                  Text(
                    t('Map location saved. Enter or confirm the address.',
                        'মানচিত্রের অবস্থান সংরক্ষিত। ঠিকানাটি লিখুন বা যাচাই করুন।'),
                    style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant),
                  ),
              ],
              if (_zoneError != null) ...[
                const SizedBox(height: 8),
                Text(
                  _zoneError == 'boundary'
                      ? t('Choose a point inside the highlighted service area.',
                          'চিহ্নিত সেবা এলাকার মধ্যে একটি স্থান বেছে নিন।')
                      : _zoneError == 'location'
                          ? t('Device location is unavailable. You can choose a point on the map.',
                              'ডিভাইসের অবস্থান পাওয়া যায়নি। মানচিত্রে একটি স্থান বেছে নিতে পারেন।')
                          : t('The map could not fully load. You can continue with the typed address.',
                              'মানচিত্র পুরোপুরি লোড হয়নি। ঠিকানা লিখে এগিয়ে যেতে পারেন।'),
                  style: TextStyle(fontSize: 13, color: scheme.error),
                ),
              ],
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: FilledButton(
                      onPressed: _pin == null ? null : _commit,
                      child: Text(t('Save map location', 'মানচিত্রের অবস্থান সংরক্ষণ করুন')),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Small indirection so tests can stub the tile URL without a real config.
abstract final class AppConfigProxy {
  static const defaultTiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
}


/// Attribution text shown in the required OpenStreetMap credit box.
Widget _attribution(BuildContext context) =>
    const Text('© OpenStreetMap contributors');
