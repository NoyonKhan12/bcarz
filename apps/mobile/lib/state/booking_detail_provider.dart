import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../api/api_client.dart';
import '../format/dates.dart';
import '../models/models.dart';
import 'api_provider.dart';
import 'session_provider.dart';

/// Screen state for the booking detail: the booking row plus a sticky
/// error shown when polling fails three times in a row.
class BookingDetailState {
  const BookingDetailState({this.booking, this.error});
  final Booking? booking;
  final String? error;
}

/// Lifecycle-aware booking detail with live polling (app-exclusive feature).
///
/// Poll cadence:
/// - HELD        -> every 5s  (hold countdown + payment urgency)
/// - IN_PROGRESS -> every 10s
/// - CONFIRMED   -> every 60s, tightening to 15s within 1h of pickup
/// - terminal    -> stop; refresh only on demand (pull-to-refresh)
/// The screen pauses/resumes the loop on app lifecycle changes. Polls back
/// off (x2) on errors; after 3 consecutive failures the loop stops and the
/// screen shows a retry view. Each successful poll of an active booking also
/// refreshes the driver/vehicle assignment card.
class BookingDetailController extends Notifier<BookingDetailState> {
  BookingDetailController(this.bookingId);

  final String bookingId;

  Timer? _timer;
  int _failures = 0;
  Duration _interval = const Duration(seconds: 5);
  bool _paused = false;

  @override
  BookingDetailState build() {
    ref.onDispose(() => _timer?.cancel());
    _paused = false;
    _refresh();
    return const BookingDetailState();
  }

  Future<void> _refresh() async {
    Booking? booking;
    String? error;
    try {
      final client = await ref.read(apiClientProvider.future);
      final json = await client.get('bookings/$bookingId') as Map<String, dynamic>;
      booking = Booking.fromJson(json);
      _failures = 0;
      _interval = _intervalFor(booking);
      // Keep the driver/vehicle card in sync for active bookings.
      if (booking.isActive) {
        ref.invalidate(bookingAssignmentProvider(bookingId));
      }
    } on ApiError catch (failure) {
      if (failure.status == 401) {
        ref.read(sessionProvider.notifier).handleUnauthorized();
        _timer?.cancel();
        return;
      }
      error = failure.code;
    } catch (_) {
      error = 'REQUEST_FAILED';
    }
    if (error != null) {
      _failures++;
      if (_failures >= 3) {
        _timer?.cancel();
        state = BookingDetailState(booking: state.booking, error: error);
        return;
      }
      _interval *= 2;
    }
    state = BookingDetailState(booking: booking ?? state.booking, error: null);
    _schedule();
  }

  Duration _intervalFor(Booking booking) {
    switch (booking.status) {
      case 'HELD':
        return const Duration(seconds: 5);
      case 'IN_PROGRESS':
        return const Duration(seconds: 10);
      case 'CONFIRMED':
        final untilPickup = booking.pickupAt.difference(nowUtc);
        if (untilPickup.inHours <= 1) return const Duration(seconds: 15);
        return const Duration(seconds: 60);
      default:
        return Duration.zero; // terminal state -> stop polling
    }
  }

  void _schedule() {
    _timer?.cancel();
    if (_paused || _interval == Duration.zero) return;
    _timer = Timer.periodic(_interval, (_) => _refresh());
  }

  /// The screen forwards app lifecycle changes so polling pauses in the
  /// background and resumes (with an immediate refresh) in the foreground.
  void setPaused(bool paused) {
    if (_paused == paused) return;
    _paused = paused;
    if (paused) {
      _timer?.cancel();
    } else {
      _refresh();
    }
  }

  /// Manual refresh (pull-to-refresh, or after cancel).
  Future<void> refresh() async {
    _failures = 0;
    await _refresh();
  }

  /// Cancel the booking (HELD, or demo-confirmed within the deadline).
  /// Throws ApiError (e.g. CANCELLATION_UNAVAILABLE) on failure.
  Future<void> cancel() async {
    final client = await ref.read(apiClientProvider.future);
    await client.post('bookings/$bookingId/cancellations');
    _failures = 0;
    await _refresh();
  }

  /// Reschedules to a new pickup instant: gets a fresh quote for the same
  /// route/vehicle class/stops, then proposes and immediately accepts the
  /// change. Throws ApiError (e.g. AVAILABILITY_CHANGED) on failure.
  Future<void> reschedule(String at) async {
    final booking = state.booking;
    if (booking == null) throw ApiError(404, 'BOOKING_NOT_FOUND');
    final client = await ref.read(apiClientProvider.future);
    final pickupLocation = booking.pickupLocation;
    final dropoffLocation = booking.dropoffLocation;
    final quoteJson = await client.post('quotes', body: {
      'service': booking.service,
      'pickup': booking.pickupZone,
      'destination': booking.destinationZone,
      'vehicleClass': booking.vehicleClass,
      'at': at,
      'pickupLocation': pickupLocation?.toJson() ?? {'address': ''},
      'dropoffLocation': dropoffLocation?.toJson() ?? {'address': ''},
      if (pickupLocation?.region != null) 'pickupRegion': pickupLocation!.region,
      if (dropoffLocation?.region != null) 'dropoffRegion': dropoffLocation!.region,
      'idempotencyKey': const Uuid().v4(),
    }) as Map<String, dynamic>;
    final changeJson = await client.post(
      'bookings/$bookingId/changes',
      body: {'quoteId': quoteJson['id']},
    ) as Map<String, dynamic>;
    await client.post('bookings/$bookingId/changes/${changeJson['id']}/acceptance');
    _failures = 0;
    await _refresh();
  }
}

final bookingDetailProvider =
    NotifierProvider.autoDispose.family<BookingDetailController, BookingDetailState, String>(
  BookingDetailController.new,
);

/// Driver/vehicle assignment for the live status card. 404 (no active
/// reservations) maps to null — "not available yet / any more".
final bookingAssignmentProvider =
    FutureProvider.autoDispose.family<Assignment?, String>((ref, bookingId) async {
  final client = await ref.watch(apiClientProvider.future);
  try {
    final json = await client.get('bookings/$bookingId/assignment');
    if (json is! Map<String, dynamic>) return null;
    return Assignment.fromJson(json);
  } on ApiError catch (error) {
    if (error.status == 404) return null;
    rethrow;
  }
});
