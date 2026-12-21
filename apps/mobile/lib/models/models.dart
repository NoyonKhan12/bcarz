/// Typed wrappers over the exact bCarz API JSON shapes.
/// Note the backend's mixed casing: quote/session/payment responses are
/// camelCase; booking rows are snake_case. Both are preserved here.
library;

class CustomerSession {
  const CustomerSession({
    required this.verified,
    required this.demo,
    required this.onlinePayments,
    required this.phoneHint,
    required this.profileRequired,
    this.fullName,
  });

  final bool verified;
  final bool demo;
  final bool onlinePayments;
  final String phoneHint;
  final bool profileRequired;
  final String? fullName;

  factory CustomerSession.fromJson(Map<String, dynamic> json) => CustomerSession(
        verified: json['verified'] == true,
        demo: json['demo'] == true,
        onlinePayments: json['onlinePayments'] == true,
        phoneHint: json['phoneHint'] as String? ?? '',
        profileRequired: json['profileRequired'] == true,
        fullName: json['fullName'] as String?,
      );
}

class CustomerProfile {
  const CustomerProfile({required this.fullName, required this.email, required this.phone});

  final String? fullName;
  final String? email;
  final String phone;

  factory CustomerProfile.fromJson(Map<String, dynamic> json) => CustomerProfile(
        fullName: json['fullName'] as String?,
        email: json['email'] as String?,
        phone: json['phone'] as String? ?? '',
      );
}

class Pin {
  const Pin({required this.lat, required this.lng});
  final double lat;
  final double lng;

  Map<String, dynamic> toJson() => {'lat': lat, 'lng': lng};

  factory Pin.fromJson(Map<String, dynamic> json) =>
      Pin(lat: (json['lat'] as num).toDouble(), lng: (json['lng'] as num).toDouble());
}

class RegionName {
  const RegionName(this.en, this.bn);
  final String en;
  final String bn;

  String forLanguage(bool bangla) => bangla ? bn : en;

  factory RegionName.fromJson(Map<String, dynamic> json) =>
      RegionName(json['en'] as String? ?? '', json['bn'] as String? ?? '');
}

/// Mirrors the web TripLocation. `region` is the region id carried in the
/// quote snapshot; `regionName` its bilingual label.
class TripLocation {
  const TripLocation({required this.address, this.pin, this.region, this.regionName});

  final String address;
  final Pin? pin;
  final String? region;
  final RegionName? regionName;

  Map<String, dynamic> toJson() => {
        'address': address,
        if (pin != null) 'pin': pin!.toJson(),
      };

  factory TripLocation.fromJson(Map<String, dynamic>? json) => TripLocation(
        address: json?['address'] as String? ?? '',
        pin: json?['pin'] is Map<String, dynamic> ? Pin.fromJson(json!['pin']) : null,
        region: json?['region'] as String?,
        regionName: json?['regionName'] is Map<String, dynamic>
            ? RegionName.fromJson(json!['regionName'])
            : null,
      );
}

class Fare {
  const Fare(this.total, this.advance, this.balance);

  /// Integer paisa strings.
  final String total;
  final String advance;
  final String balance;

  factory Fare.fromJson(Map<String, dynamic> json) => Fare(
        json['total'] as String,
        json['advance'] as String,
        json['balance'] as String,
      );
}

class Quote {
  const Quote({
    required this.id,
    required this.expiresAt,
    required this.cancellationAt,
    required this.fare,
  });

  final String id;
  final DateTime expiresAt;
  final DateTime cancellationAt;
  final Fare fare;

  factory Quote.fromJson(Map<String, dynamic> json) => Quote(
        id: json['id'] as String,
        expiresAt: DateTime.parse(json['expiresAt'] as String),
        cancellationAt: DateTime.parse(json['cancellationAt'] as String),
        fare: Fare.fromJson(json['farePaisa'] as Map<String, dynamic>),
      );
}

class HeldBooking {
  const HeldBooking({
    required this.id,
    required this.status,
    required this.expiresAt,
    required this.bookingCode,
  });

  final String id;
  final String status;
  final DateTime expiresAt;
  final String bookingCode;

  factory HeldBooking.fromJson(Map<String, dynamic> json) => HeldBooking(
        id: json['id'] as String,
        status: json['status'] as String,
        expiresAt: DateTime.parse(json['expires_at'] as String),
        bookingCode: json['booking_code'] as String,
      );
}

/// snake_case booking row (GET /bookings, GET /bookings/:id).
class Booking {
  const Booking({
    required this.id,
    required this.bookingCode,
    required this.status,
    required this.expiresAt,
    required this.pickupAt,
    required this.cancellationAt,
    required this.service,
    required this.vehicleClass,
    required this.pickupZone,
    required this.destinationZone,
    this.pickupLocation,
    this.dropoffLocation,
    this.returnAt,
    this.totalPaisa,
    this.advancePaisa,
    this.paidPaisa,
    this.paidAt,
    required this.paymentReview,
    this.refundedPaisa,
    this.refundedAt,
  });

  final String id;
  final String bookingCode;
  final String status;
  final DateTime expiresAt;
  final DateTime pickupAt;
  final DateTime cancellationAt;
  final String service;
  final String vehicleClass;
  final String pickupZone;
  final String destinationZone;
  final TripLocation? pickupLocation;
  final TripLocation? dropoffLocation;
  final DateTime? returnAt;
  final String? totalPaisa;
  final String? advancePaisa;
  final String? paidPaisa;
  final DateTime? paidAt;
  final bool paymentReview;
  final String? refundedPaisa;
  final DateTime? refundedAt;

  bool get isActive =>
      status == 'HELD' || status == 'CONFIRMED' || status == 'IN_PROGRESS';

  factory Booking.fromJson(Map<String, dynamic> json) => Booking(
        id: json['id'] as String,
        bookingCode: json['booking_code'] as String,
        status: json['status'] as String,
        expiresAt: DateTime.parse(json['expires_at'] as String),
        pickupAt: DateTime.parse(json['pickup_at'] as String),
        cancellationAt: DateTime.parse(json['cancellation_at'] as String),
        service: json['service'] as String,
        vehicleClass: json['vehicle_class'] as String,
        pickupZone: json['pickup_zone'] as String,
        destinationZone: json['destination_zone'] as String,
        pickupLocation: TripLocation.fromJson(json['pickup_location']),
        dropoffLocation: TripLocation.fromJson(json['dropoff_location']),
        returnAt: json['return_at'] == null
            ? null
            : DateTime.parse(json['return_at'] as String),
        totalPaisa: json['total_paisa'] as String?,
        advancePaisa: json['advance_paisa'] as String?,
        paidPaisa: json['paid_paisa'] as String?,
        paidAt: json['paid_at'] == null ? null : DateTime.parse(json['paid_at'] as String),
        paymentReview: json['payment_review'] == true,
        refundedPaisa: json['refunded_paisa'] as String?,
        refundedAt: json['refunded_at'] == null
            ? null
            : DateTime.parse(json['refunded_at'] as String),
      );
}

/// GET /v1/bookings/:id/assignment — driver and vehicle display details.
class Assignment {
  const Assignment({this.driver, this.vehicle});

  final AssignmentDriver? driver;
  final AssignmentVehicle? vehicle;

  bool get isEmpty => driver == null && vehicle == null;

  factory Assignment.fromJson(Map<String, dynamic> json) => Assignment(
        driver: json['driver'] is Map<String, dynamic>
            ? AssignmentDriver.fromJson(json['driver'])
            : null,
        vehicle: json['vehicle'] is Map<String, dynamic>
            ? AssignmentVehicle.fromJson(json['vehicle'])
            : null,
      );
}

class AssignmentDriver {
  const AssignmentDriver({this.name, this.nameBn, this.phone});
  final String? name;
  final String? nameBn;
  final String? phone;

  factory AssignmentDriver.fromJson(Map<String, dynamic> json) => AssignmentDriver(
        name: json['name'] as String?,
        nameBn: json['name_bn'] as String?,
        phone: json['phone'] as String?,
      );
}

class AssignmentVehicle {
  const AssignmentVehicle({this.model, this.plate, this.vehicleClass});
  final String? model;
  final String? plate;
  final String? vehicleClass;

  factory AssignmentVehicle.fromJson(Map<String, dynamic> json) => AssignmentVehicle(
        model: json['model'] as String?,
        plate: json['plate'] as String?,
        vehicleClass: json['vehicle_class'] as String?,
      );
}

class CatalogAirport {
  const CatalogAirport(this.code, this.en, this.bn, {this.zone, this.district});
  final String code;
  final String en;
  final String bn;
  final String? zone;
  final String? district;

  factory CatalogAirport.fromJson(Map<String, dynamic> json) => CatalogAirport(
        json['code'] as String? ?? '',
        json['en'] as String? ?? '',
        json['bn'] as String? ?? '',
        zone: json['zone'] as String?,
        district: json['district'] as String?,
      );
}

class CatalogRoute {
  const CatalogRoute({
    required this.service,
    required this.pickup,
    required this.destination,
    required this.vehicleClasses,
    required this.minimumReturnMinutes,
    this.pickupAirport,
    this.destinationAirport,
  });

  final String service;
  final String pickup;
  final String destination;
  final List<String> vehicleClasses;
  final Map<String, int> minimumReturnMinutes;
  final CatalogAirport? pickupAirport;
  final CatalogAirport? destinationAirport;

  int returnWindowMinutes(String vehicleClass) =>
      minimumReturnMinutes[vehicleClass] ?? 0;

  factory CatalogRoute.fromJson(Map<String, dynamic> json) {
    final returns = <String, int>{};
    final raw = json['minimumReturnMinutes'];
    if (raw is Map) {
      raw.forEach((key, value) => returns[key as String] = (value as num).toInt());
    }
    return CatalogRoute(
      service: json['service'] as String,
      pickup: json['pickup'] as String,
      destination: json['destination'] as String,
      vehicleClasses: (json['vehicleClasses'] as List).cast<String>(),
      minimumReturnMinutes: returns,
      pickupAirport: json['pickupAirport'] is Map<String, dynamic>
          ? CatalogAirport.fromJson(json['pickupAirport'])
          : null,
      destinationAirport: json['destinationAirport'] is Map<String, dynamic>
          ? CatalogAirport.fromJson(json['destinationAirport'])
          : null,
    );
  }
}

class CityRegion {
  const CityRegion({
    required this.id,
    required this.en,
    required this.bn,
    required this.zone,
    required this.mapZone,
    this.center,
  });

  final String id;
  final String en;
  final String bn;
  final String zone;
  final String mapZone;
  final List<double>? center;

  factory CityRegion.fromJson(Map<String, dynamic> json) => CityRegion(
        id: json['id'] as String,
        en: json['en'] as String,
        bn: json['bn'] as String,
        zone: json['zone'] as String,
        mapZone: json['mapZone'] as String? ?? '',
        center: (json['center'] as List?)?.map((e) => (e as num).toDouble()).toList(),
      );
}

class District {
  const District({required this.id, required this.en, required this.bn, this.mapZone});
  final String id;
  final String en;
  final String bn;
  final String? mapZone;

  factory District.fromJson(Map<String, dynamic> json) => District(
        id: json['id'] as String,
        en: json['en'] as String,
        bn: json['bn'] as String,
        mapZone: json['mapZone'] as String?,
      );
}

class DistrictRegion {
  const DistrictRegion({required this.id, required this.en, required this.bn, this.center});
  final String id;
  final String en;
  final String bn;
  final List<double>? center;

  factory DistrictRegion.fromJson(Map<String, dynamic> json) => DistrictRegion(
        id: json['id'] as String,
        en: json['en'] as String,
        bn: json['bn'] as String,
        center: (json['center'] as List?)?.map((e) => (e as num).toDouble()).toList(),
      );
}

class SavedAddress {
  const SavedAddress({required this.id, required this.label, required this.address, this.pin});
  final String id;
  final String label;
  final String address;
  final Pin? pin;

  factory SavedAddress.fromJson(Map<String, dynamic> json) => SavedAddress(
        id: json['id'] as String,
        label: json['label'] as String,
        address: json['address'] as String,
        pin: json['pin'] is Map<String, dynamic> ? Pin.fromJson(json['pin']) : null,
      );
}

class PaymentMethod {
  const PaymentMethod(this.id, this.label, this.category);
  final String id;
  final String label;
  final String category; // wallet | card | bank
  factory PaymentMethod.fromJson(Map<String, dynamic> json) => PaymentMethod(
        json['id'] as String,
        json['label'] as String,
        json['category'] as String? ?? '',
      );
}

class PaymentSession {
  const PaymentSession({required this.checkoutUrl, required this.methods});
  final String checkoutUrl;
  final List<PaymentMethod> methods;

  factory PaymentSession.fromJson(Map<String, dynamic> json) => PaymentSession(
        checkoutUrl: json['checkoutUrl'] as String,
        methods: (json['methods'] as List? ?? [])
            .whereType<Map<String, dynamic>>()
            .map(PaymentMethod.fromJson)
            .toList(),
      );
}

class MapZone {
  const MapZone({required this.center, required this.bounds, this.zoom});
  final List<double> center; // [lat, lng]
  final List<double> bounds; // [south, west, north, east]
  final int? zoom;

  bool contains(double lat, double lng) =>
      lat >= bounds[0] && lat <= bounds[2] && lng >= bounds[1] && lng <= bounds[3];

  factory MapZone.fromJson(Map<String, dynamic> json) => MapZone(
        center: (json['center'] as List).map((e) => (e as num).toDouble()).toList(),
        bounds: (json['bounds'] as List).map((e) => (e as num).toDouble()).toList(),
        zoom: json['zoom'] == null ? null : (json['zoom'] as num).toInt(),
      );
}

Map<String, MapZone> parseZones(Map<String, dynamic> json) => json.map(
      (key, value) => MapEntry(key, MapZone.fromJson(value as Map<String, dynamic>)),
    );
