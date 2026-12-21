import 'package:flutter_test/flutter_test.dart';

import 'package:bcarz_app/format/dates.dart';
import 'package:bcarz_app/format/money.dart';
import 'package:bcarz_app/format/phone.dart';
import 'package:bcarz_app/i18n/domain_labels.dart';
import 'package:bcarz_app/i18n/error_messages.dart';
import 'package:bcarz_app/models/models.dart';
import 'package:bcarz_app/state/draft_provider.dart' show BookingDraft, draftRestorable;
import 'package:bcarz_app/state/booking_form_provider.dart' show resolveRoute;

void main() {
  group('money', () {
    test('formats paisa as BDT in English digits', () {
      expect(formatMoney('450000', bangla: false), '৳4,500.00');
      expect(formatMoney('135000', bangla: false), '৳1,350.00');
      expect(formatMoney('135', bangla: false), '৳1.35');
      expect(formatMoney('0', bangla: false), '৳0.00');
    });

    test('formats paisa as BDT in Bangla digits', () {
      expect(formatMoney('450000', bangla: true), '৳৪,৫০০.০০');
      expect(formatMoney('135', bangla: true), '৳১.৩৫');
    });

    test('parses paisa strings safely', () {
      expect(parsePaisa('450000'), BigInt.from(450000));
      expect(parsePaisa(null), null);
      expect(parsePaisa(''), null);
    });
  });

  group('phone', () {
    test('normalizes every accepted Bangladesh phone shape', () {
      expect(normalizePhone('01712 345678'), '+8801712345678');
      expect(normalizePhone('+8801712345678'), '+8801712345678');
      expect(normalizePhone('8801712345678'), '+8801712345678');
      expect(normalizePhone('০১৭১২৩৪৫৬৭৮'), '+8801712345678');
      expect(normalizePhone('(01) 712-345-678'), '+8801712345678');
    });

    test('rejects invalid phones', () {
      expect(normalizePhone('0171234567'), null); // 10 digits
      expect(normalizePhone('01111111111'), null); // invalid operator prefix
      expect(normalizePhone('not a phone'), null);
    });

    test('normalizes Bangla digits for OTP entry', () {
      expect(normalizeDigits('১২৩৪৫৬'), '123456');
    });
  });

  group('dates', () {
    test('builds the exact quote instant the backend round-trips', () {
      final instant = quoteInstant('2026-12-20', '10:30');
      expect(instant, isNotNull);
      expect(RegExp(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$').hasMatch(instant!), isTrue);
      expect(DateTime.parse(instant).toUtc().toIso8601String(), instant);
    });

    test('interprets Dhaka time as UTC+06', () {
      // 10:30 Dhaka is 04:30 UTC.
      final instant = quoteInstant('2026-12-20', '10:30');
      expect(instant!.startsWith('2026-12-20T04:30:00.000Z'), isTrue);
    });

    test('rejects past pickup instants and malformed inputs', () {
      expect(quoteInstant('2020-01-01', '10:30'), null);
      expect(quoteInstant('not-a-date', '10:30'), null);
      expect(quoteInstant('2026-12-20', '25:99'), null);
      expect(quoteInstant(null, '10:30'), null);
    });

    test('formats countdowns under and over an hour', () {
      expect(formatCountdown(const Duration(minutes: 9, seconds: 5), bangla: false), '09:05');
      expect(formatCountdown(const Duration(hours: 2, minutes: 15), bangla: false), '2:15');
      expect(formatCountdown(const Duration(seconds: 59), bangla: true), '০০:৫৯');
      expect(formatCountdown(const Duration(seconds: 3), bangla: true), '০০:০৩');
      expect(formatCountdown(const Duration(seconds: 3), bangla: false), '00:03');
    });
  });

  group('draft', () {
    final validDraft = BookingDraft(
      service: 'city',
      date: '2099-01-01',
      time: '10:30',
      pickupLocation: const TripLocation(address: 'House 12, Banani'),
      dropoffLocation: const TripLocation(address: 'Gulshan Avenue'),
      pickupRegion: 'banani',
      dropoffRegion: 'gulshan-1',
    );

    test('restorable drafts pass validation', () {
      expect(draftRestorable(validDraft), isTrue);
    });

    test('rejects drafts with past times', () {
      final past = BookingDraft(
        service: 'city',
        date: '2020-01-01',
        time: '10:30',
        pickupLocation: const TripLocation(address: 'House 12, Banani'),
        dropoffLocation: const TripLocation(address: 'Gulshan Avenue'),
        pickupRegion: 'banani',
        dropoffRegion: 'gulshan-1',
      );
      expect(draftRestorable(past), isFalse);
    });

    test('rejects city drafts without both regions', () {
      final noRegion = BookingDraft(
        service: 'city',
        date: '2099-01-01',
        time: '10:30',
        pickupLocation: const TripLocation(address: 'House 12, Banani'),
        dropoffLocation: const TripLocation(address: 'Gulshan Avenue'),
        pickupRegion: '',
        dropoffRegion: 'gulshan-1',
      );
      expect(draftRestorable(noRegion), isFalse);
    });

    test('rejects drafts with short addresses', () {
      final short = BookingDraft(
        service: 'interdistrict',
        date: '2099-01-01',
        time: '10:30',
        pickupLocation: const TripLocation(address: 'ab'),
        dropoffLocation: const TripLocation(address: 'Gulshan Avenue'),
      );
      expect(draftRestorable(short), isFalse);
    });

    test('serializes and deserializes', () {
      final json = validDraft.toJson();
      final restored = BookingDraft.fromJson(json);
      expect(restored.service, 'city');
      expect(restored.pickupLocation.address, 'House 12, Banani');
      expect(restored.pickupRegion, 'banani');
    });
  });

  group('error messages', () {
    const knownCodes = [
      // quotes & bookings
      'AVAILABILITY_CHANGED', 'INVALID_RETURN_TIME', 'RETURN_TIME_OR_RATE_UNAVAILABLE',
      'RATE_UNAVAILABLE', 'INVALID_CITY_REGION', 'INVALID_DISTRICT_REGION',
      'INVALID_AIRPORT_ROUTE', 'INVALID_TRIP_LOCATION', 'QUOTE_EXPIRED', 'SIGN_IN_REQUIRED',
      // sign-in
      'INVALID_OTP', 'OTP_RESEND_LIMIT', 'OTP_RATE_LIMIT', 'INVALID_PHONE', 'INVALID_EMAIL',
      'EMAIL_DELIVERY_UNAVAILABLE', 'ALTERNATE_AUTH_UNAVAILABLE', 'EMAIL_AUTH_UNAVAILABLE',
      'OAUTH_UNAVAILABLE', 'OAUTH_FAILED', 'IDENTITY_LINK_EXPIRED', 'IDENTITY_ALREADY_LINKED',
      'SMS_NOT_CONFIGURED', 'SMS_UNAVAILABLE', 'HTTPS_REQUIRED',
      // payments
      'PAYMENT_STARTING', 'BOOKING_NOT_PAYABLE', 'PAYMENT_UNDER_REVIEW',
      'PAYMENT_METHOD_UNAVAILABLE', 'PAYMENT_EMAIL_REQUIRED', 'PAYMENT_NOT_REQUIRED',
      'PAYMENT_UNAVAILABLE', 'PAYMENT_GATEWAY_UNAVAILABLE',
      // profile / addresses / inquiries
      'PROFILE_REQUIRED', 'INVALID_PROFILE_NAME', 'INVALID_PROFILE_EMAIL',
      'SAVED_ADDRESS_LABEL_EXISTS', 'SAVED_ADDRESS_LIMIT', 'INVALID_SAVED_ADDRESS',
      'INQUIRY_RATE_LIMIT', 'INVALID_INQUIRY',
      // generic
      'INVALID_ORIGIN', 'REQUEST_FAILED',
    ];

    test('every known API code maps to both languages', () {
      for (final code in knownCodes) {
        final label = errorMessages[code];
        expect(label, isNotNull, reason: 'missing mapping for $code');
        expect(label!.en.trim(), isNotEmpty, reason: 'empty English copy for $code');
        expect(label.bn.trim(), isNotEmpty, reason: 'empty Bangla copy for $code');
      }
    });

    test('unmapped codes fall back to the generic message', () {
      expect(messageFor('SOMETHING_NEW'), unmappedError);
    });
  });

  group('booking helpers', () {
    test('active filter matches HELD, CONFIRMED, IN_PROGRESS', () {
      expect(isActiveBookingStatus('HELD'), isTrue);
      expect(isActiveBookingStatus('CONFIRMED'), isTrue);
      expect(isActiveBookingStatus('IN_PROGRESS'), isTrue);
      expect(isActiveBookingStatus('COMPLETED'), isFalse);
      expect(isActiveBookingStatus('CANCELLED'), isFalse);
      expect(isActiveBookingStatus('EXPIRED'), isFalse);
    });

    test('airport direction derives from the destination zone', () {
      expect(airportDirectionForDestination('airport'), 'dropoff');
      expect(airportDirectionForDestination('airport-cgp'), 'dropoff');
      expect(airportDirectionForDestination('dhaka'), 'pickup');
    });

    test('resolveRoute finds published fares with the Savar legacy mapping', () {
      final catalog = [
        CatalogRoute(
          service: 'interdistrict',
          pickup: 'dhaka',
          destination: 'savar',
          vehicleClasses: const ['sedan'],
          minimumReturnMinutes: const {'sedan': 600},
        ),
      ];
      expect(
        resolveRoute(catalog, service: 'interdistrict', pickupZone: 'dhaka', dropoffZone: 'savar'),
        isNotNull,
      );
      expect(
        resolveRoute(catalog, service: 'interdistrict', pickupZone: 'dhaka', dropoffZone: ' Chattogram'.trim().toLowerCase()),
        isNull,
      );
    });
  });

  group('models', () {
    test('parses a booking row (snake_case)', () {
      final booking = Booking.fromJson({
        'id': 'b34bb541-0bd0-4aa2-a5d8-32764795da55',
        'booking_code': 'BC-100001',
        'status': 'CONFIRMED',
        'expires_at': '2026-12-12T18:41:59.964Z',
        'pickup_at': '2026-12-14T04:30:00.000Z',
        'cancellation_at': '2026-12-13T04:30:00.000Z',
        'service': 'city',
        'vehicle_class': 'sedan',
        'pickup_zone': 'dhaka',
        'destination_zone': 'dhaka',
        'pickup_location': {'address': 'Banani', 'pin': {'lat': 23.79, 'lng': 90.4}, 'regionName': {'en': 'Banani', 'bn': 'বনানী'}},
        'dropoff_location': {'address': 'Gulshan'},
        'return_at': null,
        'total_paisa': '450000',
        'advance_paisa': '135000',
        'paid_paisa': '135000',
        'paid_at': '2026-12-12T18:40:00.000Z',
        'payment_review': false,
        'refunded_paisa': null,
        'refunded_at': null,
      });
      expect(booking.bookingCode, 'BC-100001');
      expect(booking.isActive, isTrue);
      expect(booking.pickupLocation?.pin?.lat, 23.79);
      expect(booking.pickupLocation?.regionName?.bn, 'বনানী');
    });

    test('parses an assignment payload', () {
      final assignment = Assignment.fromJson({
        'driver': {'name': 'Rafiqul Islam', 'name_bn': 'রফিকুল ইসলাম', 'phone': '+8801712345678'},
        'vehicle': {'model': 'Toyota Axio', 'plate': 'Dhaka Metro GA 11-2345', 'vehicle_class': 'sedan'},
      });
      expect(assignment.driver?.name, 'Rafiqul Islam');
      expect(assignment.vehicle?.plate, 'Dhaka Metro GA 11-2345');
      expect(assignment.isEmpty, isFalse);
    });

    test('parses a null assignment payload', () {
      final assignment = Assignment.fromJson({'driver': null, 'vehicle': null});
      expect(assignment.isEmpty, isTrue);
    });
  });
}
