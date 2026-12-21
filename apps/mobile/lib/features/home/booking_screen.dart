import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../format/dates.dart';
import '../../i18n/domain_labels.dart';
import '../../i18n/t.dart';
import '../../models/models.dart';
import '../../state/booking_form_provider.dart';
import '../../state/catalog_providers.dart';
import '../../state/draft_provider.dart';
import '../../state/session_provider.dart';
import '../../theme/brand_colors.dart';
import '../../widgets/bcarz_mark.dart';
import '../../widgets/common.dart';
import '../../widgets/option_tabs.dart';
import '../checkout/fare_review.dart';
import 'widgets/stop_field.dart';

/// Home tab: the two-step booking flow. Step 1 collects trip details
/// (mirrors the web homepage form); step 2 is the fare review + booking
/// (FareReview widget). The draft persists across sign-in redirects.
class BookingScreen extends ConsumerStatefulWidget {
  const BookingScreen({super.key});

  @override
  ConsumerState<BookingScreen> createState() => _BookingScreenState();
}

class _BookingScreenState extends ConsumerState<BookingScreen> {
  bool _timeError = false;
  bool _returnError = false;
  String? _locationError; // 'pickup' | 'dropoff'
  bool _draftLoaded = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _restoreDraft());
  }

  Future<void> _restoreDraft() async {
    if (_draftLoaded) return;
    _draftLoaded = true;
    final draft = await Future.microtask(() => ref.read(draftProvider));
    if (draft == null || !mounted) return;
    final form = ref.read(bookingFormProvider);
    if (form.reviewing || form.date.isNotEmpty) return;
    ref
        .read(bookingFormProvider.notifier)
        .restoreDraft(
          service: draft.service,
          airportDirection:
              draft.service == 'airport' && draft.dropoffZone != null
              ? airportDirectionForDestination(draft.dropoffZone!)
              : 'pickup',
          pickupZone: draft.pickupZone ?? '',
          dropoffZone: draft.dropoffZone ?? '',
          pickupRegion: draft.pickupRegion ?? '',
          dropoffRegion: draft.dropoffRegion ?? '',
          selectedClass: draft.selectedClass ?? '',
          date: draft.date,
          time: draft.time,
          returnDate: draft.returnDate ?? '',
          returnTime: draft.returnTime ?? '',
          pickupLocation: draft.pickupLocation,
          dropoffLocation: draft.dropoffLocation,
        );
  }

  @override
  Widget build(BuildContext context) {
    final t = bilingual(context);
    final language = LanguageProvider.of(context);
    final bangla = language == AppLanguage.bn;
    final form = ref.watch(bookingFormProvider);
    final catalog = ref.watch(catalogProvider);
    final session = ref.watch(sessionProvider);
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: Row(
          spacing: 10,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                color: BrandColors.darkSlateGray,
                borderRadius: BorderRadius.circular(8),
              ),
              child: const SizedBox.square(
                dimension: 32,
                child: Padding(
                  padding: EdgeInsets.all(5),
                  child: FittedBox(child: ExcludeSemantics(child: BcarzMark())),
                ),
              ),
            ),
            const Text('bCarz'),
          ],
        ),
      ),
      body: form.reviewing
          ? FareReview(
              onEditTrip: () {
                ref.read(draftProvider.notifier).clear();
                ref.read(bookingFormProvider.notifier).editTrip();
              },
            )
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 640),
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 20, 16, 28),
                  children: [
                    Text(
                      t('Book a ride', 'গাড়ি বুক করুন'),
                      style: Theme.of(context).textTheme.headlineMedium
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 20),
                    _BookingSection(
                      title: t('Trip direction', 'যাত্রার দিক'),
                      children: [
                        OptionTabs<bool>(
                          options: [
                            (
                              false,
                              t('One way', 'একমুখী'),
                              Icons.arrow_forward_rounded,
                            ),
                            (
                              true,
                              t('Round trip', 'যাওয়া-আসা'),
                              Icons.sync_alt_rounded,
                            ),
                          ],
                          selected: form.isRoundTrip,
                          onChanged: (roundTrip) {
                            HapticFeedback.selectionClick();
                            setState(() {
                              _returnError = false;
                              _locationError = null;
                            });
                            ref
                                .read(bookingFormProvider.notifier)
                                .setDirection(roundTrip);
                          },
                        ),
                        if (!form.isRoundTrip) ...[
                          const SizedBox(height: 20),
                          _SectionLabel(t('Trip type', 'যাত্রার ধরন')),
                          for (final (service, title, detail, icon) in [
                            (
                              'city',
                              t('City Package', 'সিটি প্যাকেজ'),
                              t('Within Dhaka', 'ঢাকার ভেতরে'),
                              Icons.location_city_rounded,
                            ),
                            (
                              'airport',
                              t('Airport Transfer', 'বিমানবন্দর ট্রান্সফার'),
                              t(
                                'Airport pickups and drop-offs',
                                'বিমানবন্দর থেকে বা বিমানবন্দরে',
                              ),
                              Icons.flight_takeoff_rounded,
                            ),
                            (
                              'interdistrict',
                              t('Inter City', 'শহর থেকে শহর'),
                              t(
                                'Travel between districts',
                                'এক জেলা থেকে অন্য জেলায়',
                              ),
                              Icons.alt_route_rounded,
                            ),
                          ]) ...[
                            if (service != 'city') const SizedBox(height: 8),
                            _TripTypeCard(
                              selected: form.service == service,
                              title: title,
                              detail: detail,
                              icon: icon,
                              onTap: () {
                                HapticFeedback.selectionClick();
                                setState(() => _locationError = null);
                                ref
                                    .read(bookingFormProvider.notifier)
                                    .selectService(service);
                              },
                            ),
                          ],
                        ],
                        if (form.isAirport) ...[
                          const SizedBox(height: 20),
                          _SectionLabel(
                            t(
                              'Airport transfer direction',
                              'বিমানবন্দর যাত্রার দিক',
                            ),
                          ),
                          OptionTabs<String>(
                            options: [
                              (
                                'pickup',
                                airportTransferLabels['pickup']!.forLanguage(
                                  bangla,
                                ),
                                Icons.flight_land_rounded,
                              ),
                              (
                                'dropoff',
                                airportTransferLabels['dropoff']!.forLanguage(
                                  bangla,
                                ),
                                Icons.flight_takeoff_rounded,
                              ),
                            ],
                            selected: form.airportDirection,
                            onChanged: (direction) {
                              HapticFeedback.selectionClick();
                              setState(() => _locationError = null);
                              ref
                                  .read(bookingFormProvider.notifier)
                                  .selectAirportDirection(direction);
                            },
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 20),
                    if (catalog.isLoading)
                      const Skeleton(height: 160)
                    else if (catalog.hasError)
                      ErrorView(
                        message: t(
                          'The booking catalog could not load. Try again.',
                          'বুকিং তালিকা লোড করা যায়নি। আবার চেষ্টা করুন।',
                        ),
                        onRetry: () => ref.invalidate(catalogProvider),
                      )
                    else ...[
                      ..._buildStopsScheduleAndVehicle(
                        context,
                        t,
                        bangla,
                        form,
                        catalog.value ?? [],
                      ),
                      const SizedBox(height: 20),
                      FilledButton.icon(
                        onPressed: () =>
                            _continue(t, form, catalog.value ?? [], session),
                        icon: const Icon(Icons.arrow_forward_rounded, size: 18),
                        iconAlignment: IconAlignment.end,
                        label: Text(t('Review trip', 'যাত্রা পর্যালোচনা করুন')),
                      ),
                    ],
                    if (_timeError)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                          t(
                            'Choose a pickup time in the future.',
                            'ভবিষ্যতের একটি যাত্রার সময় বেছে নিন।',
                          ),
                          style: TextStyle(color: scheme.error, fontSize: 13),
                        ),
                      ),
                    if (_returnError)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                          t(
                            'Choose a return departure after the outward journey and within 24 hours of pickup.',
                            'গন্তব্যে পৌঁছানোর পরে এবং যাত্রা শুরুর ২৪ ঘণ্টার মধ্যে ফেরার সময় বেছে নিন।',
                          ),
                          style: TextStyle(color: scheme.error, fontSize: 13),
                        ),
                      ),
                  ],
                ),
              ),
            ),
    );
  }

  List<Widget> _buildStopsScheduleAndVehicle(
    BuildContext context,
    Bilingual t,
    bool bangla,
    BookingFormState form,
    List<CatalogRoute> catalog,
  ) {
    final cityRegions = ref.watch(cityRegionsProvider).value ?? [];
    final districts = ref.watch(districtsProvider).value ?? [];
    final airports = ref.watch(airportsProvider).value ?? [];
    final outboundInstant = quoteInstant(form.date, form.time) == null
        ? null
        : DateTime.parse(quoteInstant(form.date, form.time)!);

    // Airport selection state.
    final selectedAirportZone = form.airportDirection == 'pickup'
        ? form.pickupZone
        : form.dropoffZone;
    final selectedAirport =
        airports
            .where((airport) => airport.zone == selectedAirportZone)
            .firstOrNull ??
        airports.where((airport) => airport.district == 'dhaka').firstOrNull ??
        airports.firstOrNull;
    final airportDistricts = districts
        .where(
          (district) =>
              airports.any((airport) => airport.district == district.id),
        )
        .toList();

    // City regions.
    final cityPickup = cityRegions
        .where((region) => region.id == form.pickupRegion)
        .firstOrNull;
    final cityDropoff = cityRegions
        .where((region) => region.id == form.dropoffRegion)
        .firstOrNull;

    // District areas.
    final pickupDistrictId = form.districtAtPickup
        ? (form.pickupZone.isEmpty
              ? (form.isAirport ? 'dhaka' : '')
              : form.pickupZone)
        : '';
    final dropoffDistrictId = form.districtAtDropoff
        ? (form.dropoffZone.isEmpty
              ? (form.isAirport ? 'dhaka' : '')
              : form.dropoffZone)
        : '';
    final pickupDistrict = districts
        .where((district) => district.id == pickupDistrictId)
        .firstOrNull;
    final dropoffDistrict = districts
        .where((district) => district.id == dropoffDistrictId)
        .firstOrNull;
    final pickupRegions = pickupDistrictId.isEmpty
        ? null
        : ref.watch(districtRegionsProvider(pickupDistrictId)).value;
    final dropoffRegions = dropoffDistrictId.isEmpty
        ? null
        : ref.watch(districtRegionsProvider(dropoffDistrictId)).value;
    final pickupArea = pickupRegions
        ?.where((region) => region.id == form.pickupRegion)
        .firstOrNull;
    final dropoffArea = dropoffRegions
        ?.where((region) => region.id == form.dropoffRegion)
        .firstOrNull;

    // Priced route.
    String? pricedPickup;
    String? pricedDropoff;
    if (form.isCity) {
      pricedPickup = cityPickup?.zone ?? 'dhaka';
      pricedDropoff = cityDropoff?.zone ?? 'dhaka';
    } else {
      pricedPickup = form.districtAtPickup
          ? pickupDistrict?.id
          : selectedAirport?.zone;
      pricedDropoff = form.districtAtDropoff
          ? dropoffDistrict?.id
          : selectedAirport?.zone;
    }
    CatalogRoute? route;
    if (form.isCity) {
      route = resolveRoute(
        catalog,
        service: form.service,
        pickupZone: pricedPickup ?? '',
        dropoffZone: pricedDropoff ?? '',
      );
    } else if (pricedPickup != null && pricedDropoff != null) {
      final legacyPickup =
          pickupDistrict?.id == 'dhaka' &&
              ['savar', 'ashulia', 'other-savar'].contains(pickupArea?.id ?? '')
          ? 'savar'
          : pricedPickup;
      final legacyDropoff =
          dropoffDistrict?.id == 'dhaka' &&
              [
                'savar',
                'ashulia',
                'other-savar',
              ].contains(dropoffArea?.id ?? '')
          ? 'savar'
          : pricedDropoff;
      route = resolveRoute(
        catalog,
        service: form.service,
        pickupZone: pricedPickup,
        dropoffZone: pricedDropoff,
        legacyPickup: legacyPickup,
        legacyDropoff: legacyDropoff,
      );
    }

    final districtStopsReady =
        (!form.districtAtPickup ||
            (pickupDistrict != null && pickupArea != null)) &&
        (!form.districtAtDropoff ||
            (dropoffDistrict != null && dropoffArea != null));
    final vehicleClass =
        route?.vehicleClasses.contains(form.selectedClass) ?? false
        ? form.selectedClass
        : route?.vehicleClasses.firstOrNull ?? '';

    return [
      _BookingSection(
        title: t('Route', 'যাত্রাপথ'),
        children: [
          StopField(
            t: t,
            bangla: bangla,
            form: form,
            pickup: true,
            cityRegions: cityRegions,
            districts: form.districtAtPickup ? districts : airportDistricts,
            regions: pickupRegions,
            district: pickupDistrict,
            region: form.isCity ? cityPickup : pickupArea,
            airports: form.isAirport ? airports : null,
            selectedAirport: selectedAirport,
            mapZone: _mapZoneFor(
              form,
              cityPickup,
              pickupDistrict,
              route,
              true,
              selectedAirport,
            ),
            showError: _locationError == 'pickup',
            onAddressChanged: (value) => ref
                .read(bookingFormProvider.notifier)
                .updateLocation(
                  TripLocation(address: value, pin: form.pickupLocation.pin),
                  pickup: true,
                ),
            onClearError: () => setState(() => _locationError = null),
          ),
          const Divider(height: 32),
          StopField(
            t: t,
            bangla: bangla,
            form: form,
            pickup: false,
            cityRegions: cityRegions,
            districts: form.districtAtDropoff ? districts : airportDistricts,
            regions: dropoffRegions,
            district: dropoffDistrict,
            region: form.isCity ? cityDropoff : dropoffArea,
            airports: form.isAirport ? airports : null,
            selectedAirport: selectedAirport,
            mapZone: _mapZoneFor(
              form,
              cityDropoff,
              dropoffDistrict,
              route,
              false,
              selectedAirport,
            ),
            showError: _locationError == 'dropoff',
            onAddressChanged: (value) => ref
                .read(bookingFormProvider.notifier)
                .updateLocation(
                  TripLocation(address: value, pin: form.dropoffLocation.pin),
                  pickup: false,
                ),
            onClearError: () => setState(() => _locationError = null),
          ),
          if (form.usesDistricts && route == null && districtStopsReady)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                t(
                  'Online booking is unavailable for this route. Choose a different pickup or drop-off area.',
                  'এই রুটে অনলাইন বুকিং সম্ভব নয়। যাত্রার এলাকা বা গন্তব্য বদলে দেখুন।',
                ),
                style: TextStyle(
                  fontSize: 13,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ),
        ],
      ),
      const SizedBox(height: 20),
      _BookingSection(
        title: t('Schedule', 'সময়সূচি'),
        caption: t('Dhaka time', 'ঢাকা সময়'),
        children: [
          Row(
            children: [
              Expanded(
                child: _DateButton(
                  label: t('Pickup date', 'যাত্রার তারিখ'),
                  value: form.date,
                  minimum: dhakaToday(),
                  onChanged: (date) {
                    setState(() => _timeError = false);
                    ref
                        .read(bookingFormProvider.notifier)
                        .setSchedule(date: date, time: form.time);
                  },
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _TimeButton(
                  label: t('Pickup time', 'যাত্রার সময়'),
                  value: form.time,
                  onChanged: (time) {
                    setState(() => _timeError = false);
                    ref
                        .read(bookingFormProvider.notifier)
                        .setSchedule(date: form.date, time: time);
                  },
                ),
              ),
            ],
          ),

          if (form.isRoundTrip) ...[
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: _DateButton(
                    label: t('Return date', 'ফেরার তারিখ'),
                    value: form.returnDate,
                    minimum: form.date.isEmpty ? dhakaToday() : form.date,
                    onChanged: (date) {
                      setState(() => _returnError = false);
                      ref
                          .read(bookingFormProvider.notifier)
                          .setReturnSchedule(date: date, time: form.returnTime);
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _TimeButton(
                    label: t('Return departure', 'ফেরার সময়'),
                    value: form.returnTime,
                    onChanged: (time) {
                      setState(() => _returnError = false);
                      ref
                          .read(bookingFormProvider.notifier)
                          .setReturnSchedule(date: form.returnDate, time: time);
                    },
                  ),
                ),
              ],
            ),
            if (route != null &&
                vehicleClass.isNotEmpty &&
                outboundInstant != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  '${t('Choose a return departure between', 'ফেরার সময় বেছে নিন')} '
                  '${formatDhaka(outboundInstant.add(Duration(minutes: route.returnWindowMinutes(vehicleClass))), bangla: bangla)}'
                  ' ${t('and', 'থেকে')} '
                  '${formatDhaka(outboundInstant.add(const Duration(hours: 24)), bangla: bangla)}.',
                  style: TextStyle(
                    fontSize: 12,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                ),
              ),
          ],
        ],
      ),
      if (route != null) ...[
        const SizedBox(height: 20),
        _BookingSection(
          title: t('Choose a vehicle', 'গাড়ি বেছে নিন'),
          children: [
            for (final option in route.vehicleClasses)
              _VehicleCard(
                option: option,
                selected: option == vehicleClass,
                bangla: bangla,
                onTap: () {
                  HapticFeedback.selectionClick();
                  ref
                      .read(bookingFormProvider.notifier)
                      .selectVehicleClass(option);
                },
              ),
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                t(
                  'Photos are illustrative. Seat counts exclude the driver.',
                  'ছবিগুলো নমুনা। আসন সংখ্যায় চালকের আসন ধরা হয়নি।',
                ),
                style: TextStyle(
                  fontSize: 12,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ),
          ],
        ),
      ],
    ];
  }

  String? _mapZoneFor(
    BookingFormState form,
    CityRegion? cityRegion,
    District? district,
    CatalogRoute? route,
    bool pickup,
    CatalogAirport? selectedAirport,
  ) {
    if (form.isCity)
      return cityRegion?.mapZone.isEmpty == true ? null : cityRegion?.mapZone;
    final side = pickup ? form.pickupZone : form.dropoffZone;
    final routeSide = pickup ? route?.pickup : route?.destination;
    if (routeSide == 'savar') return 'savar';
    if (form.isAirport && !form.districtAtPickup && pickup)
      return selectedAirport?.zone;
    if (form.isAirport && !form.districtAtDropoff && !pickup)
      return selectedAirport?.zone;
    return district?.mapZone ?? (side.isNotEmpty ? side : null);
  }

  Future<void> _continue(
    Bilingual t,
    BookingFormState form,
    List<CatalogRoute> catalog,
    SessionState session,
  ) async {
    final zone = _resolvePricedZones(form, catalog);
    final route = zone == null
        ? null
        : resolveRoute(
            catalog,
            service: form.service,
            pickupZone: zone.$1,
            dropoffZone: zone.$2,
          );
    final vehicleClass =
        route?.vehicleClasses.contains(form.selectedClass) ?? false
        ? form.selectedClass
        : route?.vehicleClasses.firstOrNull;
    if (route == null || vehicleClass == null || vehicleClass.isEmpty) {
      HapticFeedback.heavyImpact();
      return;
    }
    final pickupAt = quoteInstant(form.date, form.time);
    if (pickupAt == null) {
      setState(() => _timeError = true);
      HapticFeedback.heavyImpact();
      return;
    }
    if (form.isRoundTrip) {
      final at = DateTime.parse(pickupAt);
      final earliest = at.add(
        Duration(minutes: route.returnWindowMinutes(vehicleClass)),
      );
      final latest = at.add(const Duration(hours: 24));
      final returnAt = quoteInstant(form.returnDate, form.returnTime);
      final valid =
          returnAt != null &&
          !DateTime.parse(returnAt).isBefore(earliest) &&
          !DateTime.parse(returnAt).isAfter(latest);
      if (!valid) {
        setState(() => _returnError = true);
        HapticFeedback.heavyImpact();
        return;
      }
      setState(() => _returnError = false);
    }
    final invalidStop = form.pickupLocation.address.trim().length < 3
        ? 'pickup'
        : form.dropoffLocation.address.trim().length < 3
        ? 'dropoff'
        : null;
    setState(() => _locationError = invalidStop);
    if (invalidStop != null) {
      HapticFeedback.heavyImpact();
      return;
    }
    // Persist the draft like the web's beginBooking, then check sign-in.
    await ref
        .read(draftProvider.notifier)
        .save(
          BookingDraft(
            service: form.service,
            date: form.date,
            time: form.time,
            returnDate: form.isRoundTrip ? form.returnDate : null,
            returnTime: form.isRoundTrip ? form.returnTime : null,
            pickupLocation: form.pickupLocation,
            dropoffLocation: form.dropoffLocation,
            pickupRegion: form.pickupRegion.isEmpty ? null : form.pickupRegion,
            dropoffRegion: form.dropoffRegion.isEmpty
                ? null
                : form.dropoffRegion,
            pickupZone: route.pickup,
            dropoffZone: route.destination,
            selectedClass: vehicleClass,
          ),
        );
    HapticFeedback.mediumImpact();
    if (session.status == SessionStatus.signedOut) {
      if (!mounted) return;
      context.go('/sign-in?next=/');
      return;
    }
    ref
        .read(bookingFormProvider.notifier)
        .startReview(
          pickupZone: route.pickup,
          dropoffZone: route.destination,
          vehicleClass: vehicleClass,
        );
  }

  (String, String)? _resolvePricedZones(
    BookingFormState form,
    List<CatalogRoute> catalog,
  ) {
    final cityRegions = ref.read(cityRegionsProvider).value ?? [];
    final districts = ref.read(districtsProvider).value ?? [];
    final airports = ref.read(airportsProvider).value ?? [];
    if (form.isCity) {
      final pickup =
          cityRegions
              .where((region) => region.id == form.pickupRegion)
              .firstOrNull
              ?.zone ??
          'dhaka';
      final dropoff =
          cityRegions
              .where((region) => region.id == form.dropoffRegion)
              .firstOrNull
              ?.zone ??
          'dhaka';
      return (pickup, dropoff);
    }
    final selectedAirportZone = form.airportDirection == 'pickup'
        ? form.pickupZone
        : form.dropoffZone;
    final selectedAirport =
        airports
            .where((airport) => airport.zone == selectedAirportZone)
            .firstOrNull ??
        airports.where((airport) => airport.district == 'dhaka').firstOrNull;
    final pickupDistrict = districts
        .where(
          (district) =>
              district.id == (form.pickupZone.isEmpty ? '' : form.pickupZone),
        )
        .firstOrNull;
    final dropoffDistrict = districts
        .where(
          (district) =>
              district.id == (form.dropoffZone.isEmpty ? '' : form.dropoffZone),
        )
        .firstOrNull;
    final pricedPickup = form.districtAtPickup
        ? pickupDistrict?.id
        : selectedAirport?.zone;
    final pricedDropoff = form.districtAtDropoff
        ? dropoffDistrict?.id
        : selectedAirport?.zone;
    if (pricedPickup == null || pricedDropoff == null) return null;
    return (pricedPickup, pricedDropoff);
  }
}

class _BookingSection extends StatelessWidget {
  const _BookingSection({
    required this.title,
    this.caption,
    required this.children,
  });

  final String title;
  final String? caption;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              title,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w800,
              ),
            ),
            if (caption != null) ...[
              const SizedBox(height: 4),
              Text(
                caption!,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
            const SizedBox(height: 14),
            ...children,
          ],
        ),
      ),
    );
  }
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel(this.label);
  final String label;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        label,
        style: Theme.of(context).textTheme.titleSmall
            ?.copyWith(fontWeight: FontWeight.w800),
      ),
    );
  }
}

class _TripTypeCard extends StatelessWidget {
  const _TripTypeCard({
    required this.selected,
    required this.title,
    required this.detail,
    required this.icon,
    required this.onTap,
  });

  final bool selected;
  final String title;
  final String detail;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final titleColor = selected ? scheme.onPrimaryContainer : scheme.onSurface;
    final detailColor = selected
        ? scheme.onPrimaryContainer
        : scheme.onSurfaceVariant;
    return Semantics(
      selected: selected,
      inMutuallyExclusiveGroup: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: selected ? scheme.primaryContainer : scheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: selected ? scheme.primary : scheme.outlineVariant,
            ),
          ),
          child: Row(
            spacing: 12,
            children: [
              Container(
                height: 36,
                width: 36,
                decoration: BoxDecoration(
                  color: selected
                      ? scheme.primary
                      : scheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(9),
                ),
                child: Icon(
                  icon,
                  size: 18,
                  color: selected ? scheme.onPrimary : detailColor,
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 3,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: titleColor,
                      ),
                    ),
                    Text(
                      detail,
                      style: TextStyle(fontSize: 12, color: detailColor),
                    ),
                  ],
                ),
              ),
              Icon(
                selected ? Icons.check_circle : Icons.radio_button_unchecked,
                color: selected ? scheme.primary : scheme.outline,
                size: 20,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _VehicleCard extends StatelessWidget {
  const _VehicleCard({
    required this.option,
    required this.selected,
    required this.bangla,
    required this.onTap,
  });

  final String option;
  final bool selected;
  final bool bangla;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final vehicle = vehicles[option];
    if (vehicle == null) return const SizedBox.shrink();
    final titleColor = selected ? scheme.onPrimaryContainer : scheme.onSurface;
    final detailColor = selected
        ? scheme.onPrimaryContainer
        : scheme.onSurfaceVariant;
    final seats = bangla
        ? vehicle.seats.toString().replaceAllMapped(
            RegExp(r'\d'),
            (match) => '০১২৩৪৫৬৭৮৯'[int.parse(match[0]!)],
          )
        : vehicle.seats.toString();
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: selected ? scheme.primaryContainer : scheme.surface,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: selected ? scheme.primary : scheme.outline,
              width: selected ? 2 : 1,
            ),
          ),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: Image.asset(
                  vehicle.asset,
                  width: 84,
                  height: 62,
                  fit: BoxFit.cover,
                  cacheWidth: 168,
                  errorBuilder: (_, __, ___) => Container(
                    width: 84,
                    height: 62,
                    color: scheme.surfaceContainerHighest,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      bangla ? vehicle.bn : vehicle.en,
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 15,
                        color: titleColor,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '$seats ${bangla ? 'আসন' : 'seats'}',
                      style: TextStyle(fontSize: 12, color: detailColor),
                    ),
                  ],
                ),
              ),
              Icon(
                selected ? Icons.check_circle : Icons.circle_outlined,
                color: selected ? scheme.onPrimaryContainer : scheme.outline,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DateButton extends StatelessWidget {
  const _DateButton({
    required this.label,
    required this.value,
    required this.minimum,
    required this.onChanged,
  });
  final String label;
  final String value;
  final String minimum;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final date = DateTime.tryParse(value);
    return _ScheduleButton(
      label: label,
      value: date == null
          ? null
          : MaterialLocalizations.of(context).formatShortDate(date),
      icon: Icons.calendar_today_outlined,
      onPressed: () async {
        final picked = await showDatePicker(
          context: context,
          initialDate: value.isEmpty
              ? DateTime.parse(minimum)
              : DateTime.parse(value),
          firstDate: DateTime.parse(minimum),
          lastDate: DateTime.parse(minimum).add(const Duration(days: 365)),
        );
        if (picked != null) {
          final text =
              '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
          HapticFeedback.selectionClick();
          onChanged(text);
        }
      },
    );
  }
}

class _TimeButton extends StatelessWidget {
  const _TimeButton({
    required this.label,
    required this.value,
    required this.onChanged,
  });
  final String label;
  final String value;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    final match = RegExp(r'^([01]\d|2[0-3]):([0-5]\d)$').firstMatch(value);
    final time = match == null
        ? null
        : TimeOfDay(hour: int.parse(match[1]!), minute: int.parse(match[2]!));
    return _ScheduleButton(
      label: label,
      value: time == null
          ? null
          : MaterialLocalizations.of(context).formatTimeOfDay(time),
      icon: Icons.schedule_rounded,
      onPressed: () async {
        final picked = await showTimePicker(
          context: context,
          initialTime: time ?? TimeOfDay.now(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(alwaysUse24HourFormat: false),
            child: child!,
          ),
        );
        if (picked != null) {
          HapticFeedback.selectionClick();
          onChanged(
            '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}',
          );
        }
      },
    );
  }
}

class _ScheduleButton extends StatelessWidget {
  const _ScheduleButton({
    required this.label,
    required this.value,
    required this.icon,
    required this.onPressed,
  });

  final String label;
  final String? value;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return OutlinedButton(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(
        alignment: Alignment.centerLeft,
        minimumSize: const Size(0, 64),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        side: BorderSide(color: scheme.outlineVariant),
      ),
      child: Row(
        spacing: 10,
        children: [
          Icon(icon, size: 18),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 3,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 12,
                    color: scheme.onSurfaceVariant,
                  ),
                ),
                if (value != null)
                  Text(
                    value!,
                    style: TextStyle(
                      fontSize: 14,
                      color: scheme.onSurface,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Exported so fare_review can reuse the header brand row.
class BookingBrandBar extends StatelessWidget {
  const BookingBrandBar({super.key, required this.bangla});
  final bool bangla;

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      bangla
          ? 'assets/brand/bcarz-horizontal-dark.png'
          : 'assets/brand/bcarz-horizontal-light.png',
      height: 26,
      errorBuilder: (_, __, ___) => const Text('bCarz'),
    );
  }
}
