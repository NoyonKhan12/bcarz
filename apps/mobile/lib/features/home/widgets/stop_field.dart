import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../i18n/t.dart';
import '../../../models/models.dart';
import '../../../state/booking_form_provider.dart';
import '../../../state/catalog_providers.dart';
import '../../map/trip_map_sheet.dart';
import 'searchable_picker_sheet.dart';

/// One stop (pickup or drop-off) in the booking form: area + region pickers,
/// saved-address quick pick, address input and optional map pin.
class StopField extends ConsumerWidget {
  const StopField({
    super.key,
    required this.t,
    required this.bangla,
    required this.form,
    required this.pickup,
    required this.cityRegions,
    required this.districts,
    required this.regions,
    required this.district,
    required this.region,
    required this.airports,
    required this.selectedAirport,
    required this.mapZone,
    required this.showError,
    required this.onAddressChanged,
    required this.onClearError,
  });

  final Bilingual t;
  final bool bangla;
  final BookingFormState form;
  final bool pickup;
  final List<CityRegion> cityRegions;
  final List<District> districts;
  final List<DistrictRegion>? regions;
  final District? district;
  final dynamic region; // CityRegion | DistrictRegion
  final List<CatalogAirport>? airports;
  final CatalogAirport? selectedAirport;
  final String? mapZone;
  final bool showError;
  final ValueChanged<String> onAddressChanged;
  final VoidCallback onClearError;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final location = pickup ? form.pickupLocation : form.dropoffLocation;
    final label = pickup ? t('Pickup', 'যাত্রার স্থান') : t('Drop-off', 'গন্তব্য');
    final areaLabel = t('Area', 'এলাকা');
    final isAirportStop = form.isAirport && !((pickup && form.districtAtPickup) || (!pickup && form.districtAtDropoff));
    final needsDistrict = pickup ? form.districtAtPickup : form.districtAtDropoff;
    final savedAddresses = ref.watch(savedAddressesProvider).value ?? [];
    final zones = ref.watch(bookingZonesProvider).value ?? {};

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: 12),

        // Area selector
        if (needsDistrict)
          _pickerTile(
            context,
            label: areaLabel,
            value: district == null ? t('Choose an area', 'একটি এলাকা বেছে নিন') : (bangla ? district!.bn : district!.en),
            icon: Icons.map_outlined,
            onTap: () async {
              final selected = await showSearchablePicker(
                context,
                title: areaLabel,
                options: districts.map((district) => PickerOption(district.id, district.en, district.bn)).toList(),
                selectedId: district?.id,
              );
              if (selected != null) {
                ref.read(bookingFormProvider.notifier).selectDistrict(selected, pickup: pickup);
              }
            },
          )
        else if (isAirportStop && selectedAirport != null) ...[
          // Airport side: district of the airport first, then the airport
          // itself when the district has more than one.
          _pickerTile(
            context,
            label: areaLabel,
            value: _airportDistrictLabel(districts, selectedAirport!, bangla, t),
            icon: Icons.map_outlined,
            onTap: () async {
              final selected = await showSearchablePicker(
                context,
                title: areaLabel,
                options: districts.map((district) => PickerOption(district.id, district.en, district.bn)).toList(),
                selectedId: selectedAirport!.district,
              );
              if (selected != null) {
                final first = (airports ?? const <CatalogAirport>[])
                    .where((airport) => airport.district == selected)
                    .firstOrNull;
                if (first != null) {
                  ref.read(bookingFormProvider.notifier).setAirport(first.zone ?? '', airport: first);
                }
              }
            },
          ),
          if ((airports?.length ?? 0) > 1)
            _pickerTile(
              context,
              label: t('Airport', 'বিমানবন্দর'),
              value: '${bangla ? selectedAirport!.bn : selectedAirport!.en} (${selectedAirport!.code})',
              icon: Icons.flight,
              onTap: () async {
                final selected = await showSearchablePicker(
                  context,
                  title: t('Airport area', 'বিমানবন্দর এলাকা'),
                  options: airports!
                      .map((airport) => PickerOption(
                            airport.zone ?? '',
                            airport.en,
                            airport.bn,
                            subtitleEn: '(${airport.code})',
                            subtitleBn: '(${airport.code})',
                          ))
                      .toList(),
                  selectedId: selectedAirport!.zone,
                );
                if (selected != null && selected.isNotEmpty) {
                  final airport = airports!.firstWhere((option) => option.zone == selected);
                  ref.read(bookingFormProvider.notifier).setAirport(selected, airport: airport);
                }
              },
            ),
        ],

        // Region selector (city regions or district regions)
        if (form.isCity)
          _pickerTile(
            context,
            label: t('Region', 'অঞ্চল'),
            value: _regionLabel(region, bangla),
            icon: Icons.place_outlined,
            onTap: () async {
              final selected = await showSearchablePicker(
                context,
                title: t('Choose a region', 'অঞ্চল বেছে নিন'),
                options: cityRegions
                    .map((region) => PickerOption(region.id, region.en, region.bn, pinned: region.id.startsWith('other-')))
                    .toList(),
                selectedId: region is CityRegion ? region.id : null,
                emptyText: t(
                  'No matching regions. Choose an area above, then enter the address.',
                  'মিলছে এমন কোনো অঞ্চল নেই। উপরে এলাকা বেছে নিয়ে ঠিকানা লিখুন।',
                ),
              );
              if (selected != null) {
                ref.read(bookingFormProvider.notifier).selectRegion(selected, pickup: pickup);
              }
            },
          )
        else if (needsDistrict && district != null)
          _pickerTile(
            context,
            label: t('Region', 'অঞ্চল'),
            value: regions == null ? t('Loading regions…', 'অঞ্চল লোড হচ্ছে…') : _regionLabel(region, bangla),
            icon: Icons.place_outlined,
            onTap: regions == null
                ? null
                : () async {
                    final selected = await showSearchablePicker(
                      context,
                      title: t('Choose a region', 'অঞ্চল বেছে নিন'),
                      options: regions!
                          .map((region) => PickerOption(region.id, region.en, region.bn, pinned: region.id.startsWith('other-')))
                          .toList(),
                      selectedId: region is DistrictRegion ? region.id : null,
                      emptyText: t(
                        'No matching regions. Choose an area above, then enter the address.',
                        'মিলছে এমন কোনো অঞ্চল নেই। উপরে এলাকা বেছে নিয়ে ঠিকানা লিখুন।',
                      ),
                    );
                    if (selected != null) {
                      ref.read(bookingFormProvider.notifier).selectRegion(selected, pickup: pickup);
                    }
                  },
          ),

        // Saved address quick pick (inside map zone)
        if (mapZone != null && zones[mapZone] != null && savedAddresses.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () async {
                  final zone = zones[mapZone!];
                  final options = savedAddresses
                      .where((address) => address.pin == null || zone!.contains(address.pin!.lat, address.pin!.lng))
                      .toList();
                  final selected = await showSearchablePicker(
                    context,
                    title: t('Use a saved address', 'সংরক্ষিত ঠিকানা ব্যবহার করুন'),
                    options: options
                        .map((address) => PickerOption(
                              address.id,
                              address.label,
                              address.label,
                              subtitleEn: address.address,
                              subtitleBn: address.address,
                            ))
                        .toList(),
                  );
                  if (selected != null) {
                    final address = options.firstWhere((option) => option.id == selected);
                    ref.read(bookingFormProvider.notifier).updateLocation(
                          TripLocation(address: address.address, pin: address.pin),
                          pickup: pickup,
                        );
                    onClearError();
                  }
                },
                icon: const Icon(Icons.bookmark_outline, size: 16),
                label: Text(
                  t('Use a saved address', 'সংরক্ষিত ঠিকানা ব্যবহার করুন'),
                  style: const TextStyle(fontSize: 13),
                ),
              ),
            ),
          ),

        // Address input
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: _AddressField(
            location: location,
            isAirportStop: isAirportStop,
            readOnly: isAirportStop && (airports?.length ?? 0) <= 1,
            label: isAirportStop
                ? t('Airport address', 'বিমানবন্দরের ঠিকানা')
                : t('Address or landmark', 'ঠিকানা বা পরিচিত স্থান'),
            errorText: showError ? t('Enter at least 3 characters for this address.', 'ঠিকানায় কমপক্ষে ৩টি অক্ষর লিখুন।') : null,
            onChanged: (value) {
              onAddressChanged(value);
              if (showError) onClearError();
            },
          ),
        ),

        // Map actions
        if (mapZone != null && (!form.isAirport || !isAirportStop))
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Wrap(
              spacing: 8,
              children: [
                TextButton.icon(
                  onPressed: () async {
                    HapticFeedback.selectionClick();
                    final result = await showTripMapSheet(
                      context,
                      zoneId: mapZone!,
                      label: label,
                      initial: location,
                      regionCenter: _centerOf(region),
                    );
                    if (result != null) {
                      ref.read(bookingFormProvider.notifier).updateLocation(result, pickup: pickup);
                    }
                  },
                  icon: Icon(location.pin != null ? Icons.edit_location : Icons.add_location_alt, size: 18),
                  label: Text(
                    location.pin != null
                        ? t('Edit map location', 'মানচিত্রের অবস্থান বদলান')
                        : t('Set map location', 'মানচিত্রে অবস্থান নির্ধারণ করুন'),
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
                if (location.pin != null)
                  TextButton(
                    onPressed: () => ref.read(bookingFormProvider.notifier).updateLocation(
                          TripLocation(address: location.address),
                          pickup: pickup,
                        ),
                    child: Text(
                      t('Remove map location', 'মানচিত্রের অবস্থান সরান'),
                      style: const TextStyle(fontSize: 13),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }

  List<double>? _centerOf(dynamic region) {
    if (region is CityRegion) return region.center;
    if (region is DistrictRegion) return region.center;
    return null;
  }

  String _airportDistrictLabel(
    List<District> districts,
    CatalogAirport airport,
    bool bangla,
    Bilingual t,
  ) {
    final district = districts.where((district) => district.id == airport.district).firstOrNull;
    if (district != null) return bangla ? district.bn : district.en;
    return airport.district ?? t('Choose an area', 'একটি এলাকা বেছে নিন');
  }

  String _regionLabel(dynamic region, bool bangla) {
    if (region is CityRegion) return bangla ? region.bn : region.en;
    if (region is DistrictRegion) return bangla ? region.bn : region.en;
    return t('Choose a region', 'অঞ্চল বেছে নিন');
  }

  Widget _pickerTile(
    BuildContext context, {
    required String label,
    required String value,
    required IconData icon,
    VoidCallback? onTap,
  }) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: InputDecorator(
          decoration: InputDecoration(
            labelText: label,
            isDense: true,
            suffixIcon: onTap == null ? null : const Icon(Icons.expand_more),
            filled: true,
            fillColor: scheme.surface,
          ),
          child: Row(
            children: [
              Icon(icon, size: 18, color: scheme.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  value,
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Address field that keeps its own controller in sync with the upstream
/// TripLocation (rebuilds happen on every form state change).
class _AddressField extends StatefulWidget {
  const _AddressField({
    required this.location,
    required this.isAirportStop,
    required this.readOnly,
    required this.label,
    required this.errorText,
    required this.onChanged,
  });

  final TripLocation location;
  final bool isAirportStop;
  final bool readOnly;
  final String label;
  final String? errorText;
  final ValueChanged<String> onChanged;

  @override
  State<_AddressField> createState() => _AddressFieldState();
}

class _AddressFieldState extends State<_AddressField> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.location.address);
  }

  @override
  void didUpdateWidget(_AddressField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.location.address != _controller.text) {
      _controller.text = widget.location.address;
      _controller.selection = TextSelection.collapsed(offset: _controller.text.length);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: _controller,
      maxLength: 160,
      readOnly: widget.readOnly,
      decoration: InputDecoration(
        labelText: widget.label,
        counterText: '',
        errorText: widget.errorText,
      ),
      onChanged: widget.onChanged,
    );
  }
}
