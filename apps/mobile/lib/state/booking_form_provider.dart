import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/models.dart';

/// Booking form state — the mobile twin of the web homepage's useState set.
/// Field semantics mirror page.tsx exactly so validation, route lookup and
/// the draft all behave identically.
class BookingFormState {
  const BookingFormState({
    this.service = 'city',
    this.lastOneWayService = 'interdistrict',
    this.airportDirection = 'pickup',
    this.pickupZone = '',
    this.dropoffZone = '',
    this.pickupRegion = '',
    this.dropoffRegion = '',
    this.selectedClass = '',
    this.date = '',
    this.time = '',
    this.returnDate = '',
    this.returnTime = '',
    this.pickupLocation = const TripLocation(address: ''),
    this.dropoffLocation = const TripLocation(address: ''),
    this.reviewing = false,
  });

  final String service; // city | airport | interdistrict | return
  final String lastOneWayService;
  final String airportDirection; // pickup | dropoff
  final String pickupZone;
  final String dropoffZone;
  final String pickupRegion;
  final String dropoffRegion;
  final String selectedClass;
  final String date; // YYYY-MM-DD
  final String time; // HH:MM (Dhaka)
  final String returnDate;
  final String returnTime;
  final TripLocation pickupLocation;
  final TripLocation dropoffLocation;
  final bool reviewing; // step 2 (fare review + booking)

  bool get isCity => service == 'city';
  bool get isAirport => service == 'airport';
  bool get isRoundTrip => service == 'return';
  bool get usesDistricts => !isCity;

  /// The side (if any) that is the airport stop for airport transfers.
  bool get districtAtPickup => usesDistricts && (!isAirport || airportDirection == 'dropoff');
  bool get districtAtDropoff => usesDistricts && (!isAirport || airportDirection == 'pickup');

  /// Selected one-way service when toggling back from round trip.
  BookingFormState copyWith({
    String? service,
    String? lastOneWayService,
    String? airportDirection,
    String? pickupZone,
    String? dropoffZone,
    Object? pickupRegion = _unset,
    Object? dropoffRegion = _unset,
    Object? selectedClass = _unset,
    String? date,
    String? time,
    String? returnDate,
    String? returnTime,
    TripLocation? pickupLocation,
    TripLocation? dropoffLocation,
    bool? reviewing,
  }) {
    return BookingFormState(
      service: service ?? this.service,
      lastOneWayService: lastOneWayService ?? this.lastOneWayService,
      airportDirection: airportDirection ?? this.airportDirection,
      pickupZone: pickupZone ?? this.pickupZone,
      dropoffZone: dropoffZone ?? this.dropoffZone,
      pickupRegion: pickupRegion == _unset ? this.pickupRegion : pickupRegion as String? ?? '',
      dropoffRegion: dropoffRegion == _unset ? this.dropoffRegion : dropoffRegion as String? ?? '',
      selectedClass: selectedClass == _unset ? this.selectedClass : selectedClass as String? ?? '',
      date: date ?? this.date,
      time: time ?? this.time,
      returnDate: returnDate ?? this.returnDate,
      returnTime: returnTime ?? this.returnTime,
      pickupLocation: pickupLocation ?? this.pickupLocation,
      dropoffLocation: dropoffLocation ?? this.dropoffLocation,
      reviewing: reviewing ?? this.reviewing,
    );
  }

  static const _unset = Object();
}

class BookingFormController extends Notifier<BookingFormState> {
  @override
  BookingFormState build() => const BookingFormState();

  void selectService(String next) {
    if (next == state.service) return;
    final sharesDistrictStops =
        (state.service == 'interdistrict' || state.service == 'return') &&
            (next == 'interdistrict' || next == 'return');
    var updated = state;
    if (next == 'return') {
      updated = updated.copyWith(lastOneWayService: state.service);
    }
    if (!sharesDistrictStops) {
      updated = updated.copyWith(
        pickupRegion: null,
        dropoffRegion: null,
        selectedClass: null,
        pickupZone: '',
        dropoffZone: '',
        pickupLocation: const TripLocation(address: ''),
        dropoffLocation: const TripLocation(address: ''),
      );
    }
    if (next != 'return') {
      updated = updated.copyWith(returnDate: '', returnTime: '');
    }
    state = updated.copyWith(service: next, reviewing: false);
  }

  /// One way <-> round trip, keeping the last one-way service.
  void setDirection(bool roundTrip) {
    if (roundTrip) {
      selectService('return');
    } else {
      selectService(state.lastOneWayService);
    }
  }

  void selectAirportDirection(String direction) {
    if (direction == state.airportDirection) return;
    final airportStop = state.airportDirection == 'pickup' ? state.pickupLocation : state.dropoffLocation;
    final otherStop = state.airportDirection == 'pickup' ? state.dropoffLocation : state.pickupLocation;
    final otherZone = state.airportDirection == 'pickup' ? state.dropoffZone : state.pickupZone;
    final otherRegion = state.airportDirection == 'pickup' ? state.dropoffRegion : state.pickupRegion;
    state = state.copyWith(
      airportDirection: direction,
      pickupZone: direction == 'pickup' ? state.pickupZone : otherZone,
      dropoffZone: direction == 'dropoff' ? state.dropoffZone : otherZone,
      pickupRegion: direction == 'dropoff' ? otherRegion : null,
      dropoffRegion: direction == 'pickup' ? otherRegion : null,
      pickupLocation: direction == 'pickup' ? airportStop : otherStop,
      dropoffLocation: direction == 'dropoff' ? airportStop : otherStop,
      reviewing: false,
    );
  }

  void selectDistrict(String districtId, {required bool pickup}) {
    if ((pickup ? state.pickupZone : state.dropoffZone) == districtId) return;
    state = state.copyWith(
      pickupZone: pickup ? districtId : state.pickupZone,
      dropoffZone: pickup ? state.dropoffZone : districtId,
      pickupRegion: pickup ? null : _keep(state.pickupRegion),
      dropoffRegion: pickup ? _keep(state.dropoffRegion) : null,
      pickupLocation: pickup ? const TripLocation(address: '') : state.pickupLocation,
      dropoffLocation: pickup ? state.dropoffLocation : const TripLocation(address: ''),
      reviewing: false,
    );
  }

  static String? _keep(String value) => value.isEmpty ? null : value;

  void selectRegion(String regionId, {required bool pickup}) {
    state = state.copyWith(
      pickupRegion: pickup ? regionId : _keep(state.pickupRegion),
      dropoffRegion: pickup ? _keep(state.dropoffRegion) : regionId,
      pickupLocation: pickup && state.pickupRegion.isNotEmpty
          ? const TripLocation(address: '')
          : state.pickupLocation,
      dropoffLocation: pickup ? state.dropoffLocation : (state.dropoffRegion.isNotEmpty ? const TripLocation(address: '') : state.dropoffLocation),
      reviewing: false,
    );
  }

  void updateLocation(TripLocation location, {required bool pickup}) {
    state = state.copyWith(
      pickupLocation: pickup ? location : state.pickupLocation,
      dropoffLocation: pickup ? state.dropoffLocation : location,
    );
  }

  void setAirport(String zone, {required CatalogAirport airport}) {
    final target = state.airportDirection == 'pickup';
    state = state.copyWith(
      pickupZone: target ? zone : state.pickupZone,
      dropoffZone: target ? state.dropoffZone : zone,
      pickupLocation: target ? TripLocation(address: airport.en) : state.pickupLocation,
      dropoffLocation: target ? state.dropoffLocation : TripLocation(address: airport.en),
      reviewing: false,
    );
  }

  void setSchedule({String? date, String? time}) {
    state = state.copyWith(date: date, time: time, reviewing: false);
  }

  void setReturnSchedule({String? date, String? time}) {
    state = state.copyWith(returnDate: date, returnTime: time, reviewing: false);
  }

  void selectVehicleClass(String vehicleClass) {
    state = state.copyWith(selectedClass: vehicleClass, reviewing: false);
  }

  /// Enters the review step, snapshotting the priced zones like the web's
  /// beginBooking (which sets pickupZone/dropoffZone from the route).
  void startReview({required String pickupZone, required String dropoffZone, required String vehicleClass}) {
    state = state.copyWith(
      pickupZone: pickupZone,
      dropoffZone: dropoffZone,
      selectedClass: vehicleClass,
      reviewing: true,
    );
  }

  void editTrip() {
    state = state.copyWith(reviewing: false);
  }

  /// Applies a restored draft (validated upstream by draftRestorable).
  void restoreDraft({
    required String service,
    String? airportDirection,
    required String pickupZone,
    required String dropoffZone,
    required String pickupRegion,
    required String dropoffRegion,
    required String selectedClass,
    required String date,
    required String time,
    required String returnDate,
    required String returnTime,
    required TripLocation pickupLocation,
    required TripLocation dropoffLocation,
  }) {
    state = BookingFormState(
      service: service,
      lastOneWayService: service == 'return' ? 'interdistrict' : service,
      airportDirection: airportDirection ?? 'pickup',
      pickupZone: pickupZone,
      dropoffZone: dropoffZone,
      pickupRegion: pickupRegion,
      dropoffRegion: dropoffRegion,
      selectedClass: selectedClass,
      date: date,
      time: time,
      returnDate: returnDate,
      returnTime: returnTime,
      pickupLocation: pickupLocation,
      dropoffLocation: dropoffLocation,
    );
  }
}

final bookingFormProvider =
    NotifierProvider<BookingFormController, BookingFormState>(BookingFormController.new);

/// Resolves the priced route, mirroring the web's route lookup in page.tsx:
/// - City: pickup/dropoff fare zones derived from the selected city regions
///   (dhaka/savar; defaults dhaka).
/// - District services: district ids, with the Savar legacy mapping
///   (dhaka district + savar/ashulia region -> savar fare zone), falling
///   back to the district id pair.
/// - Airport: the airport zone on one side and the district id on the other.
CatalogRoute? resolveRoute(
  List<CatalogRoute> catalog, {
  required String service,
  required String pickupZone,
  required String dropoffZone,
  String? legacyPickup,
  String? legacyDropoff,
}) {
  final routes = catalog.where((route) => route.service == service);
  return routes
          .where((route) => route.pickup == pickupZone && route.destination == dropoffZone)
          .firstOrNull ??
      (legacyPickup == null || legacyDropoff == null
          ? null
          : routes
              .where((route) => route.pickup == legacyPickup && route.destination == legacyDropoff)
              .firstOrNull);
}
